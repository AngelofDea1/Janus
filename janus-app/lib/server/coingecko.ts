/**
 * CoinGecko API client. Server side only: the key never reaches the browser.
 * COINGECKO_API_KEY   your key
 * COINGECKO_API_PLAN  "pro" (Analyst / Lite / Pro, pro-api.coingecko.com) or "demo" (api.coingecko.com). Default pro.
 */
import { SOLANA_MINT_OVERRIDES, type CgDerivativeTicker, type SpotLeg } from "../funding";

const PLAN = (process.env.COINGECKO_API_PLAN || "pro").toLowerCase();
const BASE = PLAN === "demo" ? "https://api.coingecko.com/api/v3" : "https://pro-api.coingecko.com/api/v3";
const HEADER = PLAN === "demo" ? "x-cg-demo-api-key" : "x-cg-pro-api-key";

export const coingeckoConfigured = () => Boolean(process.env.COINGECKO_API_KEY);

export class CoinGeckoError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** In-memory cache for responses too large for Next's fetch cache (2 MB). Survives warm invocations. */
const memo = new Map<string, { at: number; v: unknown; p?: Promise<unknown> }>();
async function remember<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return (hit.p ?? hit.v) as T;
  const p = load().then((v) => { memo.set(key, { at: Date.now(), v }); return v; }).catch((e) => { if (hit) return hit.v as T; memo.delete(key); throw e; });
  memo.set(key, { at: Date.now(), v: hit?.v, p }); // share one in-flight request
  return p;
}

async function cg<T>(path: string, ttlSec: number): Promise<T> {
  return remember(path, ttlSec * 1000, async () => {
    const key = process.env.COINGECKO_API_KEY;
    if (!key) throw new CoinGeckoError(503, "COINGECKO_API_KEY is not set");
    const res = await fetch(`${BASE}${path}`, { headers: { accept: "application/json", [HEADER]: key }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new CoinGeckoError(res.status, `CoinGecko ${res.status} on ${path.split("?")[0]}`);
    return res.json() as Promise<T>;
  });
}

/** Every derivatives ticker CoinGecko tracks (traded in the last 24h). */
export const getDerivatives = () => cg<CgDerivativeTicker[]>("/derivatives", 60);

export interface DerivExchange { id: string; name: string; image: string; url: string; open_interest_btc: number; number_of_perpetual_pairs: number; trade_volume_24h_btc: string }
/** Derivatives exchanges with logos and size, for the venue list. */
export const getDerivativeExchanges = () => cg<DerivExchange[]>("/derivatives/exchanges?per_page=250", 3600);

export interface CoinMeta { id: string; symbol: string; name: string; image: string; current_price: number | null; price_change_percentage_24h: number | null; market_cap: number | null }
/** Name, logo, price and 24h change for up to 250 coin ids. */
export async function getCoinMeta(ids: string[]): Promise<Record<string, CoinMeta>> {
  const uniq = [...new Set(ids.filter(Boolean))].sort();
  if (!uniq.length) return {};
  const out: Record<string, CoinMeta> = {};
  for (let i = 0; i < uniq.length; i += 250) {
    const chunk = uniq.slice(i, i + 250);
    const rows = await cg<CoinMeta[]>(`/coins/markets?vs_currency=usd&ids=${chunk.join(",")}&per_page=250&sparkline=false`, 600);
    for (const r of rows) out[r.id] = r;
  }
  return out;
}

/** Solana mint for each coin id, from CoinGecko's platform map (one large call, cached for a day). */
export async function getSolanaMints(ids: string[]): Promise<Record<string, string>> {
  const list = await cg<{ id: string; platforms?: Record<string, string> }[]>("/coins/list?include_platform=true", 86_400);
  const want = new Set(ids);
  const out: Record<string, string> = {};
  for (const c of list) if (want.has(c.id) && c.platforms?.solana) out[c.id] = c.platforms.solana;
  for (const id of ids) if (SOLANA_MINT_OVERRIDES[id]) out[id] = SOLANA_MINT_OVERRIDES[id].mint;
  return out;
}

interface PoolAttrs { name: string; address: string; reserve_in_usd: string; pool_fee_percentage?: string | null; volume_usd?: { h24?: string } }
type PoolRow = { id: string; attributes: PoolAttrs; relationships?: { dex?: { data?: { id: string } }; base_token?: { data?: { id: string } }; quote_token?: { data?: { id: string } } } };

const STABLES = new Set([
  "solana_EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "solana_Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);
const WSOL = "solana_So11111111111111111111111111111111111111112";
/** Pools with no published fee: assume a conservative 0.25%. */
export const DEFAULT_POOL_FEE_PCT = 0.25;

const prettyDex = (id: string) =>
  ({ orca: "Orca", raydium: "Raydium", "raydium-clmm": "Raydium CLMM", "raydium-cp": "Raydium CPMM", meteora: "Meteora", "meteora-dlmm": "Meteora DLMM", "meteora-damm-v2": "Meteora DAMM", phoenix: "Phoenix", "lifinity-v2": "Lifinity", pumpswap: "PumpSwap" } as Record<string, string>)[id] ??
  id.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * The spot leg for a Solana token from CoinGecko on-chain data: the deepest pool where it trades against USDC or USDT
 * (SOL pairs as a fallback, since Jupiter routes through SOL). Liquidity for impact is the three deepest such pools.
 */
export async function getSpotLeg(asset: string, mint: string): Promise<SpotLeg | null> {
  const self = `solana_${mint}`;
  const j = await cg<{ data: PoolRow[] }>(`/onchain/networks/solana/tokens/${mint}/pools?page=1`, 600);
  const other = (p: PoolRow) => {
    const b = p.relationships?.base_token?.data?.id, q = p.relationships?.quote_token?.data?.id;
    return b === self ? q : q === self ? b : null;
  };
  const stable = j.data.filter((p) => STABLES.has(other(p) ?? ""));
  const viaSol = mint === SOLANA_MINT_OVERRIDES.solana.mint ? [] : j.data.filter((p) => other(p) === WSOL);
  const pools = (stable.length ? stable : viaSol).sort((x, y) => Number(y.attributes.reserve_in_usd) - Number(x.attributes.reserve_in_usd));
  const p = pools[0];
  if (!p) return null;
  const fee = p.attributes.pool_fee_percentage;
  const feeKnown = fee !== null && fee !== undefined && fee !== "" && Number.isFinite(Number(fee));
  return {
    asset, poolName: p.attributes.name, dex: prettyDex(p.relationships?.dex?.data?.id ?? "dex"), poolAddress: p.attributes.address,
    reserveUsd: Number(p.attributes.reserve_in_usd),
    totalReserveUsd: pools.slice(0, 3).reduce((s, x) => s + Number(x.attributes.reserve_in_usd || 0), 0),
    feePct: feeKnown ? Number(fee) : DEFAULT_POOL_FEE_PCT, feeKnown,
    volume24h: Number(p.attributes.volume_usd?.h24 ?? 0),
  };
}

/** Fill in pool fees the token-pools endpoint left out, in one request. */
export async function fillPoolFees(legs: SpotLeg[]) {
  const missing = legs.filter((l) => !l.feeKnown).map((l) => l.poolAddress);
  for (let i = 0; i < missing.length; i += 30) {
    try {
      const pj = await cg<{ data: { attributes: PoolAttrs }[] }>(`/onchain/networks/solana/pools/multi/${missing.slice(i, i + 30).join(",")}`, 3600);
      const fees = new Map(pj.data.map((d) => [d.attributes.address, d.attributes.pool_fee_percentage]));
      for (const l of legs) {
        const f = fees.get(l.poolAddress);
        if (f !== null && f !== undefined && f !== "" && Number.isFinite(Number(f))) { l.feePct = Number(f); l.feeKnown = true; }
      }
    } catch { /* keep the conservative default */ }
  }
}

/** Hourly closes for a Solana pool, oldest first. Up to 1,000 hours. */
export async function getPoolHourlyCloses(pool: string, hours = 720): Promise<{ t: number; c: number }[]> {
  type R = { data: { attributes: { ohlcv_list: number[][] } } };
  const j = await cg<R>(`/onchain/networks/solana/pools/${pool}/ohlcv/hour?aggregate=1&limit=${Math.min(1000, hours)}&currency=usd`, 900);
  return j.data.attributes.ohlcv_list.map((r) => ({ t: r[0] * 1000, c: r[4] })).sort((a, b) => a.t - b.t);
}
