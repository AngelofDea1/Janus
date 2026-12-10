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

/** CoinGecko's ids for every derivatives exchange. */
export const getDerivativeExchangeIds = () => cg<{ id: string; name: string }[]>("/derivatives/exchanges/list", 3600);

interface CgExchangeTicker {
  symbol: string; base: string; target: string; coin_id?: string | null; contract_type: string; last: number | null;
  index: number | null; index_basis_percentage: number | null; bid_ask_spread: number | null; funding_rate: number | null;
  open_interest_usd: number | null; converted_volume?: { usd?: string }; last_traded: number; expired_at: number | null;
}
interface CgExchangeDetail { name: string; image: string; url: string; open_interest_btc: number; number_of_perpetual_pairs: number; tickers?: CgExchangeTicker[] }

/** One exchange with every unexpired market, mapped to the shape of the /derivatives tickers. */
export async function getExchangeTickers(id: string): Promise<{ detail: CgExchangeDetail; tickers: CgDerivativeTicker[] }> {
  const d = await cg<CgExchangeDetail>(`/derivatives/exchanges/${encodeURIComponent(id)}?include_tickers=unexpired`, 30);
  const tickers = (d.tickers ?? []).map((t) => ({
    market: d.name, exchange_id: id, symbol: t.symbol, index_id: t.base, coin_id: t.coin_id ?? null,
    price: t.last ?? 0, contract_type: t.contract_type, index: t.index, basis: t.index_basis_percentage,
    // this endpoint gives bid-ask as a fraction (0.0004 = 0.04%); the rest of Janus uses percent
    spread: t.bid_ask_spread === null || t.bid_ask_spread === undefined ? null : t.bid_ask_spread * 100,
    funding_rate: t.funding_rate, open_interest: t.open_interest_usd, volume_24h: Number(t.converted_volume?.usd ?? 0),
    last_traded_at: t.last_traded, expired_at: t.expired_at,
  }));
  return { detail: d, tickers };
}

/** Every ticker CoinGecko tracks across the top exchanges (first 100 by default). Kept for reference only. */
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
  // CoinGecko's token-pools endpoint covers every Solana DEX it indexes (Raydium, Orca, Meteora, Phoenix, Lifinity, PumpSwap...)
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
  // fee from the pool record, else from the tier in its name ("SOL / USDC 0.04%")
  const nameFee = p.attributes.name.match(/(\d+(?:\.\d+)?)%\s*$/)?.[1];
  const fee = p.attributes.pool_fee_percentage ?? nameFee ?? null;
  const feeKnown = fee !== null && fee !== undefined && fee !== "" && Number.isFinite(Number(fee));
  return {
    asset, poolName: p.attributes.name, dex: prettyDex(p.relationships?.dex?.data?.id ?? "dex"), poolAddress: p.attributes.address,
    reserveUsd: Number(p.attributes.reserve_in_usd),
    totalReserveUsd: pools.slice(0, 3).reduce((s, x) => s + Number(x.attributes.reserve_in_usd || 0), 0),
    feePct: feeKnown ? Number(fee) : DEFAULT_POOL_FEE_PCT, feeKnown,
    volume24h: Number(p.attributes.volume_usd?.h24 ?? 0),
    pools: pools.slice(0, 5).map((x) => ({ dex: prettyDex(x.relationships?.dex?.data?.id ?? "dex"), name: x.attributes.name, address: x.attributes.address, reserveUsd: Number(x.attributes.reserve_in_usd) })),
    dexCount: new Set(j.data.map((x) => x.relationships?.dex?.data?.id)).size,
  };
}

/** Solana DEXes CoinGecko indexes on-chain. */
export async function getSolanaDexes(): Promise<{ id: string; name: string }[]> {
  const out: { id: string; name: string }[] = [];
  // the list is paginated and the page size is not documented, so read pages until one comes back empty or repeats
  const seen = new Set<string>();
  for (let page = 1; page <= 10; page++) {
    const j = await cg<{ data: { id: string; attributes: { name: string } }[] }>(`/onchain/networks/solana/dexes?page=${page}`, 86_400).catch(() => ({ data: [] }));
    const fresh = (j.data ?? []).filter((d) => !seen.has(d.id));
    if (!fresh.length) break;
    for (const d of fresh) { seen.add(d.id); out.push({ id: d.id, name: d.attributes.name }); }
  }
  return out;
}

/** Name, logo and price by ticker symbol (highest market cap wins), for places that only know a symbol. */
export async function getCoinMetaBySymbols(symbols: string[]): Promise<Record<string, CoinMeta>> {
  const uniq = [...new Set(symbols.map((s) => s.toLowerCase()).filter((s) => /^[a-z0-9]{1,15}$/.test(s)))].sort();
  if (!uniq.length) return {};
  const out: Record<string, CoinMeta> = {};
  for (let i = 0; i < uniq.length; i += 50) {
    const rows = await cg<CoinMeta[]>(`/coins/markets?vs_currency=usd&symbols=${uniq.slice(i, i + 50).join(",")}&include_tokens=top&per_page=250&sparkline=false`, 3600);
    for (const r of rows) { const k = r.symbol.toUpperCase(); if (!out[k] || (r.market_cap ?? 0) > (out[k].market_cap ?? 0)) out[k] = r; }
  }
  return out;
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

/**
 * xStock (tokenized stock on Solana) for each ticker, e.g. NVDA -> NVDAx. Only coins whose name says xStock are accepted,
 * so a stock ticker never picks up an unrelated crypto logo.
 */
export async function getXStocks(tickers: string[]): Promise<Record<string, { id: string; name: string; symbol: string; image: string }>> {
  const uniq = [...new Set(tickers.map((t) => t.toUpperCase()).filter((t) => /^[A-Z0-9]{1,10}$/.test(t)))].sort();
  const out: Record<string, { id: string; name: string; symbol: string; image: string }> = {};
  for (let i = 0; i < uniq.length; i += 50) {
    const chunk = uniq.slice(i, i + 50);
    const rows = await cg<CoinMeta[]>(`/coins/markets?vs_currency=usd&symbols=${chunk.map((t) => `${t.toLowerCase()}x`).join(",")}&include_tokens=all&per_page=250&sparkline=false`, 86_400);
    for (const r of rows) {
      if (!/xstock/i.test(r.name)) continue;
      const t = r.symbol.toUpperCase().replace(/X$/, "");
      if (chunk.includes(t) && (!out[t])) out[t] = { id: r.id, name: r.name, symbol: r.symbol.replace(/x$/i, "x").toUpperCase().replace(/X$/, "x"), image: r.image };
    }
  }
  return out;
}
