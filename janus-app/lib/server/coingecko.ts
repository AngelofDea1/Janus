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

type PoolRow = { id: string; attributes: PoolAttrs; relationships?: { dex?: { data?: { id: string } }; base_token?: { data?: { id: string } }; quote_token?: { data?: { id: string } } } };

/**
 * The spot leg for each tracked asset, from CoinGecko on-chain data: the deepest Solana pool where the asset trades
 * against USDC or USDT. Liquidity for impact is the sum of the three deepest such pools, since Jupiter splits orders.
 */
export async function getSpotLegs(): Promise<Partial<Record<TrackedAsset, SpotLeg>>> {
  const out: Partial<Record<TrackedAsset, SpotLeg>> = {};
  await Promise.all(ASSETS_TRACKED.map(async (asset) => {
    const mint = SOLANA_SPOT[asset].mint;
    const self = `solana_${mint}`;
    try {
      const j = await cg<{ data: PoolRow[] }>(`/onchain/networks/solana/tokens/${mint}/pools?page=1&include=base_token,quote_token,dex`, 300);
      const stablePair = (p: PoolRow) => {
        const b = p.relationships?.base_token?.data?.id, q = p.relationships?.quote_token?.data?.id;
        return (b === self && STABLES.has(q ?? "")) || (q === self && STABLES.has(b ?? ""));
      };
      const pools = j.data.filter(stablePair).sort((x, y) => Number(y.attributes.reserve_in_usd) - Number(x.attributes.reserve_in_usd));
      const p = pools[0];
      if (!p) return;
      const fee = p.attributes.pool_fee_percentage;
      const feeKnown = fee !== null && fee !== undefined && fee !== "" && Number.isFinite(Number(fee));
      out[asset] = {
        asset, poolName: p.attributes.name, dex: prettyDex(p.relationships?.dex?.data?.id ?? "dex"), poolAddress: p.attributes.address,
        reserveUsd: Number(p.attributes.reserve_in_usd),
        totalReserveUsd: pools.slice(0, 3).reduce((s, x) => s + Number(x.attributes.reserve_in_usd || 0), 0),
        feePct: feeKnown ? Number(fee) : DEFAULT_POOL_FEE_PCT, feeKnown,
        volume24h: Number(p.attributes.volume_usd?.h24 ?? 0),
      };
    } catch { /* leave this asset without a spot leg */ }
  }));
  // fill in fees the token-pools endpoint left out
  const missing = Object.values(out).filter((l) => !l!.feeKnown).map((l) => l!.poolAddress);
  if (missing.length) {
    try {
      const pj = await cg<{ data: { attributes: PoolAttrs }[] }>(`/onchain/networks/solana/pools/multi/${missing.join(",")}`, 3600);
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
