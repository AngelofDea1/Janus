import { clusterApiUrl, Connection } from "@solana/web3.js";
import { CLUSTER, PROGRAM_ID, ASSET_LIST, type AssetSymbol } from "../config";
import { fetchConfig, fetchVault, parseEvents, vaultPda, type VaultEvent, type VaultState, type ConfigState } from "../vault";

const PUBLIC_RPC = () => clusterApiUrl(CLUSTER);
const primaryRpc = () => process.env.SOLANA_RPC_URL || process.env.NEXT_PUBLIC_RPC_URL || PUBLIC_RPC();

/** Until this time, server reads skip the keyed RPC: it answered 429 (rate limit or plan quota used up). */
let primaryDownUntil = 0;

/**
 * fetch for the server Connection: send to the keyed RPC, and if it answers 429, send the same request to the
 * public devnet endpoint instead and keep using it for 10 minutes. Without this, a used-up RPC plan takes the vault,
 * ledger and keeper offline even though devnet itself is fine.
 */
const fallbackFetch: typeof fetch = async (input, init) => {
  const primary = primaryRpc(), pub = PUBLIC_RPC();
  if (primary === pub || Date.now() < primaryDownUntil) return fetch(pub, init);
  const res = await fetch(input, init);
  if (res.status !== 429) return res;
  primaryDownUntil = Date.now() + 10 * 60_000;
  return fetch(pub, init);
};

/** Server RPC. SOLANA_RPC_URL can hold a private (keyed) endpoint that never reaches the browser. */
export const serverConnection = () =>
  new Connection(primaryRpc(), {
    commitment: "confirmed",
    // fail fast on 429 instead of stacking retries inside a serverless function
    disableRetryOnRateLimit: true,
    fetch: fallbackFetch,
  });

/** The public devnet endpoint rate-limits hard, so read less from it than from a keyed RPC. */
const privateRpc = () => Date.now() >= primaryDownUntil && Boolean(process.env.SOLANA_RPC_URL || (process.env.NEXT_PUBLIC_RPC_URL && !process.env.NEXT_PUBLIC_RPC_URL.includes("api.devnet.solana.com")));

const memo = new Map<string, { at: number; v: unknown }>();
async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.v as T;
  try {
    const v = await load();
    memo.set(key, { at: Date.now(), v });
    return v;
  } catch (e) {
    if (hit) return hit.v as T; // serve the last good value if the RPC is having a moment
    throw e;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Program events from the most recent transactions, newest first. Returns what it could read if the RPC throttles. */
export function getEvents(limit = 200): Promise<VaultEvent[]> {
  const fast = privateRpc();
  const want = fast ? limit : Math.min(limit, 60);
  return cached(`events:${want}`, fast ? 20_000 : 60_000, async () => {
    const conn = serverConnection();
    const sigs = (await conn.getSignaturesForAddress(PROGRAM_ID, { limit: want })).filter((s) => !s.err);
    const events: VaultEvent[] = [];
    const width = fast ? 8 : 2;
    let throttled = 0;
    for (let i = 0; i < sigs.length; i += width) {
      const chunk = sigs.slice(i, i + width);
      const txs = await Promise.all(chunk.map((s) =>
        conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }).catch(() => { throttled++; return null; })));
      txs.forEach((tx, k) => {
        if (tx?.meta?.logMessages) events.push(...parseEvents(tx.meta.logMessages, chunk[k].signature, tx.blockTime ?? chunk[k].blockTime ?? null));
      });
      if (throttled > 4) break;
      if (!fast) await sleep(150);
    }
    if (!events.length && throttled) throw new Error("The Solana RPC is rate limiting. Try again in a moment.");
    return events.sort((a, b) => b.ts - a.ts);
  });
}

export interface VaultSummary extends VaultState {
  apyPct: number;
  apyWindowDays: number;
  depositors: number;
  history: { t: number; v: number }[];
}

export interface ProtocolState { config: ConfigState; vaults: VaultSummary[]; tvl: number; totalYield: number; insurance: number; harvests: number; updatedAt: number }

export function getProtocolState(): Promise<ProtocolState> {
  return cached("protocol", 15_000, async () => {
    const conn = serverConnection();
    const [config, events, ...vaults] = await Promise.all([
      fetchConfig(conn),
      getEvents(300).catch(() => [] as VaultEvent[]),
      ...ASSET_LIST.map((a) => fetchVault(conn, a.symbol)),
    ]);
    const summaries: VaultSummary[] = [];
    for (const v of vaults) {
      if (!v) continue;
      const mine = events.filter((e) => "vault" in e && e.vault === v.address).sort((a, b) => a.ts - b.ts);
      summaries.push({ ...v, ...trailingApy(mine, v.tvl), depositors: new Set(mine.filter((e) => e.kind === "Deposited").map((e) => (e as { user: string }).user)).size, history: tvlHistory(mine, v.tvl) });
    }
    return {
      config, vaults: summaries,
      tvl: summaries.reduce((s, v) => s + v.tvl, 0),
      totalYield: summaries.reduce((s, v) => s + v.totalYield, 0),
      insurance: summaries.reduce((s, v) => s + v.insuranceBalance, 0),
      harvests: summaries.reduce((s, v) => s + v.harvestCount, 0),
      updatedAt: Date.now(),
    };
  });
}

/**
 * Trailing APY from what the keeper actually paid the vault (net of the insurance cut),
 * over the last 7 days or since the first harvest, whichever is shorter.
 */
function trailingApy(events: VaultEvent[], tvl: number) {
  const now = Date.now(), week = 7 * 86400e3;
  const h = events.filter((e): e is Extract<VaultEvent, { kind: "YieldHarvested" }> => e.kind === "YieldHarvested" && e.ts > now - week);
  if (!h.length || tvl <= 0) return { apyPct: 0, apyWindowDays: 0 };
  const windowMs = Math.max(3600e3, now - h[0].ts);
  const earned = h.reduce((s, e) => s + (e.amount - e.fee), 0);
  const base = Math.max(1, tvl - earned);
  return { apyPct: (earned / base) * (365 * 86400e3 / windowMs) * 100, apyWindowDays: windowMs / 86400e3 };
}

/** Rebuild TVL over time from the events (oldest first), anchored to the live value. */
function tvlHistory(events: VaultEvent[], liveTvl: number) {
  const pts: { t: number; v: number }[] = [];
  let cur: number | null = null;
  for (const e of events) {
    if (e.kind === "Deposited" || e.kind === "YieldHarvested") cur = e.totalAssets;
    else if (e.kind === "WithdrawalRequested" && cur !== null) cur = Math.max(0, cur - e.assets);
    if (cur !== null) pts.push({ t: e.ts, v: cur });
  }
  pts.push({ t: Date.now(), v: liveTvl });
  // keep the payload small: at most 160 points, always including the first and the live value
  if (pts.length <= 160) return pts;
  const step = (pts.length - 1) / 159;
  return Array.from({ length: 160 }, (_, i) => pts[Math.round(i * step)]);
}

