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

/** Forward one JSON-RPC body (already checked by the caller) to the keyed RPC, with the same 429 fallback. */
export const forwardRpc = (body: string) =>
  fallbackFetch(primaryRpc(), { method: "POST", headers: { "content-type": "application/json" }, body, signal: AbortSignal.timeout(25_000) });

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

/**
 * Transactions never change once confirmed, so each one is read once and kept. A refresh asks only for
 * signatures newer than the newest one already read, so it costs one call plus one per new transaction
 * instead of re-reading the last few hundred every time (that used up the RPC plan's credits in under a day).
 */
const STORE_MAX = 300;
interface StoredTx { signature: string; events: VaultEvent[] }
let store: StoredTx[] = []; // newest first
let storeAt = 0;
let refreshing: Promise<StoredTx[]> | null = null;
let reachedStart = false; // the program has no older transactions than the oldest one kept

async function readTxs(conn: Connection, sigs: { signature: string; blockTime?: number | null }[], fast: boolean) {
  const out: StoredTx[] = [];
  const width = fast ? 8 : 2;
  let failed = 0;
  for (let i = 0; i < sigs.length; i += width) {
    const chunk = sigs.slice(i, i + width);
    const txs = await Promise.all(chunk.map((s) =>
      conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }).catch(() => { failed++; return null; })));
    txs.forEach((tx, k) => {
      if (!tx) { failed++; return; }
      out.push({ signature: chunk[k].signature, events: tx.meta?.logMessages ? parseEvents(tx.meta.logMessages, chunk[k].signature, tx.blockTime ?? chunk[k].blockTime ?? null) : [] });
    });
    if (failed > 4) break;
    if (!fast) await sleep(150);
  }
  return { out, complete: failed === 0 && out.length === sigs.length };
}

async function refreshStore(): Promise<StoredTx[]> {
  const fast = privateRpc();
  const conn = serverConnection();
  const newest = store[0]?.signature;
  const want = fast ? STORE_MAX : 60;
  const sigs = (await conn.getSignaturesForAddress(PROGRAM_ID, newest ? { limit: want, until: newest } : { limit: want })).filter((s) => !s.err);
  if (!sigs.length) { if (!newest) reachedStart = true; return store; }
  const { out, complete } = await readTxs(conn, sigs, fast);
  // Only keep a batch that read in full: `until` skips anything older than the newest kept signature,
  // so a gap left by a throttled read would never be filled in.
  const gap = newest && sigs.length >= want; // more new transactions than one page: start over from this page
  const merged = gap ? out : [...out, ...store];
  if (complete) {
    store = merged.slice(0, STORE_MAX);
    // After a start on the public endpoint (60 at most), fill the rest of the window with older transactions.
    const oldest = store[store.length - 1]?.signature;
    if (fast && oldest && !reachedStart && store.length < STORE_MAX) {
      const ask = STORE_MAX - store.length;
      const older = (await conn.getSignaturesForAddress(PROGRAM_ID, { limit: ask, before: oldest })).filter((s) => !s.err);
      const back = await readTxs(conn, older, fast);
      if (back.complete) { store = [...store, ...back.out]; if (older.length < ask) reachedStart = true; }
    }
    return store;
  }
  if (!store.length && !out.length) throw new Error("The Solana RPC is rate limiting. Try again in a moment.");
  return merged.slice(0, STORE_MAX);
}

/** Program events from the most recent transactions, newest first. */
export async function getEvents(limit = 200): Promise<VaultEvent[]> {
  let txs = store;
  if (Date.now() - storeAt > 20_000 || !store.length) {
    refreshing ??= refreshStore().finally(() => { refreshing = null; });
    try { txs = await refreshing; storeAt = Date.now(); }
    catch (e) { if (!store.length) throw e; }
  }
  return txs.slice(0, limit).flatMap((t) => t.events).sort((a, b) => b.ts - a.ts);
}

export interface VaultSummary extends VaultState {
  apyPct: number;
  apyWindowDays: number;
  depositors: number;
  history: { t: number; v: number }[];
}

export interface ProtocolState { config: ConfigState; vaults: VaultSummary[]; tvl: number; totalYield: number; insurance: number; harvests: number; updatedAt: number }

export function getProtocolState(): Promise<ProtocolState> {
  return cached("protocol", 60_000, async () => {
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

