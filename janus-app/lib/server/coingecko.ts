/**
 * CoinGecko API client. Server side only: the key never reaches the browser.
 * COINGECKO_API_KEY   your key
 * COINGECKO_API_PLAN  "pro" (Analyst / Lite / Pro, pro-api.coingecko.com) or "demo" (api.coingecko.com). Default pro.
 */
import { SOLANA_SPOT, ASSETS_TRACKED, type CgDerivativeTicker, type SpotLeg, type TrackedAsset } from "../funding";

const PLAN = (process.env.COINGECKO_API_PLAN || "pro").toLowerCase();
const BASE = PLAN === "demo" ? "https://api.coingecko.com/api/v3" : "https://pro-api.coingecko.com/api/v3";
const HEADER = PLAN === "demo" ? "x-cg-demo-api-key" : "x-cg-pro-api-key";

export const coingeckoConfigured = () => Boolean(process.env.COINGECKO_API_KEY);

export class CoinGeckoError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function cg<T>(path: string, revalidate: number): Promise<T> {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new CoinGeckoError(503, "COINGECKO_API_KEY is not set");
  const res = await fetch(`${BASE}${path}`, {
    headers: { accept: "application/json", [HEADER]: key },
    next: { revalidate },
    signal: AbortSignal.timeout(15_000),
  } as RequestInit);
  if (!res.ok) throw new CoinGeckoError(res.status, `CoinGecko ${res.status} on ${path.split("?")[0]}`);
  return res.json() as Promise<T>;
}

/** Every derivatives ticker CoinGecko tracks (traded in the last 24h). Large payload, cached 60s. */
export const getDerivatives = () => cg<CgDerivativeTicker[]>("/derivatives", 60);

interface PoolAttrs {
  name: string; address: string; reserve_in_usd: string; pool_fee_percentage: string | null;
  volume_usd: { h24: string }; base_token_price_usd: string;
}
interface JsonApi<T> { data: T; included?: { id: string; type: string; attributes: PoolAttrs; relationships?: { dex?: { data?: { id: string } }; base_token?: { data?: { id: string } }; quote_token?: { data?: { id: string } } } }[] }

const STABLES = new Set([
  "solana_EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "solana_Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);
/** Pools with no published fee: assume a conservative 0.25%. */
export const DEFAULT_POOL_FEE_PCT = 0.25;

/**
 * The deepest Solana pool for each tracked asset (the spot leg), from CoinGecko onchain data.
 * One request: tokens/multi with top_pools included.
 */
export async function getSpotLegs(): Promise<Partial<Record<TrackedAsset, SpotLeg>>> {
  const byMint = new Map(ASSETS_TRACKED.map((a) => [SOLANA_SPOT[a].mint, a]));
  const addrs = ASSETS_TRACKED.map((a) => SOLANA_SPOT[a].mint).join(",");
  type Tok = { id: string; attributes: { address: string; total_reserve_in_usd?: string }; relationships?: { top_pools?: { data: { id: string }[] } } };
  const j = await cg<JsonApi<Tok[]>>(`/onchain/networks/solana/tokens/multi/${addrs}?include=top_pools`, 300);
  const pools = new Map((j.included ?? []).filter((x) => x.type === "pool").map((p) => [p.id, p]));
  const out: Partial<Record<TrackedAsset, SpotLeg>> = {};
  for (const t of j.data) {
    const asset = byMint.get(t.attributes.address);
    if (!asset) continue;
    const self = `solana_${t.attributes.address}`;
    const cands = (t.relationships?.top_pools?.data ?? []).map((r) => pools.get(r.id)).filter(Boolean) as NonNullable<JsonApi<unknown>["included"]>;
    // The spot leg buys the asset with a stablecoin, so prefer pools where it is the base and the quote is USDC/USDT.
    const score = (p: (typeof cands)[number]) => {
      const base = p.relationships?.base_token?.data?.id === self ? 2 : 0;
      const stable = STABLES.has(p.relationships?.quote_token?.data?.id ?? "") ? 1 : 0;
      return base + stable;
    };
    const ranked = cands.sort((x, y) => score(y) - score(x) || Number(y.attributes.reserve_in_usd) - Number(x.attributes.reserve_in_usd));
    const p = ranked[0];
    if (!p) continue;
    out[asset] = {
      asset, poolName: p.attributes.name, dex: prettyDex(p.relationships?.dex?.data?.id ?? "dex"), poolAddress: p.attributes.address,
      reserveUsd: Number(p.attributes.reserve_in_usd), totalReserveUsd: Number(t.attributes.total_reserve_in_usd ?? 0), feePct: DEFAULT_POOL_FEE_PCT,
      volume24h: Number(p.attributes.volume_usd?.h24 ?? 0),
    };
  }
  // pool fees are only on the pool endpoint: one more request for all chosen pools
  const chosen = Object.values(out).map((l) => l!.poolAddress);
  if (chosen.length) {
    try {
      const pj = await cg<JsonApi<{ attributes: PoolAttrs }[]>>(`/onchain/networks/solana/pools/multi/${chosen.join(",")}`, 3600);
      const fees = new Map(pj.data.map((d) => [d.attributes.address, d.attributes.pool_fee_percentage]));
      for (const l of Object.values(out)) {
        const f = fees.get(l!.poolAddress);
        if (f !== null && f !== undefined && f !== "" && Number.isFinite(Number(f))) { l!.feePct = Number(f); l!.feeKnown = true; }
      }
    } catch { /* keep the conservative default */ }
  }
  return out;
}

const prettyDex = (id: string) =>
  ({ "orca": "Orca", "raydium": "Raydium", "raydium-clmm": "Raydium CLMM", "meteora": "Meteora", "meteora-dlmm": "Meteora DLMM", "phoenix": "Phoenix", "lifinity-v2": "Lifinity" } as Record<string, string>)[id] ??
  id.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/** Hourly closes for a Solana pool, oldest first. Up to 1,000 hours. */
export async function getPoolHourlyCloses(pool: string, hours = 720): Promise<{ t: number; c: number }[]> {
  type R = { data: { attributes: { ohlcv_list: number[][] } } };
  const j = await cg<R>(`/onchain/networks/solana/pools/${pool}/ohlcv/hour?aggregate=1&limit=${Math.min(1000, hours)}&currency=usd`, 900);
  return j.data.attributes.ohlcv_list.map((r) => ({ t: r[0] * 1000, c: r[4] })).sort((a, b) => a.t - b.t);
}

/** USD prices for CoinGecko coin ids. */
export const getPrices = (ids: string[]) =>
  cg<Record<string, { usd: number; usd_24h_change?: number }>>(`/simple/price?ids=${ids.join(",")}&vs_currencies=usd&include_24hr_change=true`, 60);
