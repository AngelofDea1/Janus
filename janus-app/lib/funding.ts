/**
 * Funding-rate maths. Pure functions, shared by the API routes, the keeper and the tests.
 *
 * Units, so the numbers stay right:
 *  - CoinGecko `/derivatives` returns `funding_rate` as a PERCENT per settlement (0.0043 = 0.0043%).
 *  - Venues settle on different intervals (Hyperliquid every 1h, Binance every 8h...). We convert every
 *    rate to percent PER HOUR before comparing, then annualise with 8,760 hours.
 *  - `spread` is the bid-ask spread in percent; `basis` is (perp - index) / index in percent;
 *    `open_interest` and `volume_24h` are USD.
 */

export interface CgDerivativeTicker {
  market: string;
  symbol: string;
  index_id: string;
  coin_id?: string | null;
  exchange_id?: string | null;
  price: string | number;
  price_percentage_change_24h?: number;
  contract_type: string;
  index: number | null;
  basis: number | null;
  spread: number | null;
  funding_rate: number | null;
  open_interest: number | null;
  volume_24h: number | null;
  last_traded_at: number;
  expired_at?: number | null;
}

export interface Venue {
  key: string;
  name: string;
  kind: "Solana DEX" | "Onchain DEX" | "CEX";
  /** Settlement interval in hours, as each venue documents it. */
  intervalH: number;
  /** Assumed taker fee in percent per fill, base tier. */
  takerPct: number;
  /** How CoinGecko names the market. */
  match: RegExp;
}

/** Venues the strategy is allowed to use. Anything else in the CoinGecko feed is ignored. */
export const VENUES: Venue[] = [
  { key: "pacifica", name: "Pacifica", kind: "Solana DEX", intervalH: 1, takerPct: 0.04, match: /pacifica/i },
  { key: "hyperliquid", name: "Hyperliquid", kind: "Onchain DEX", intervalH: 1, takerPct: 0.045, match: /hyperliquid/i },
  { key: "lighter", name: "Lighter", kind: "Onchain DEX", intervalH: 1, takerPct: 0.0, match: /^lighter/i },
  { key: "dydx", name: "dYdX", kind: "Onchain DEX", intervalH: 1, takerPct: 0.05, match: /dydx/i },
  { key: "aster", name: "Aster", kind: "Onchain DEX", intervalH: 8, takerPct: 0.035, match: /aster/i },
  { key: "binance", name: "Binance", kind: "CEX", intervalH: 8, takerPct: 0.05, match: /^binance \(futures\)|binance_futures/i },
  { key: "bybit", name: "Bybit", kind: "CEX", intervalH: 8, takerPct: 0.055, match: /^bybit/i },
  { key: "okx", name: "OKX", kind: "CEX", intervalH: 8, takerPct: 0.05, match: /^okx|okex/i },
  { key: "bitget", name: "Bitget", kind: "CEX", intervalH: 8, takerPct: 0.06, match: /^bitget/i },
  { key: "gate", name: "Gate", kind: "CEX", intervalH: 8, takerPct: 0.05, match: /^gate/i },
];

/** Drift was exploited on 1 April 2026 and is paused; never route to it. */
export const EXCLUDED_MARKETS = /drift/i;

export const ASSETS_TRACKED = ["SOL", "BTC", "ETH", "JUP", "JTO", "PYTH", "BONK", "WIF", "RAY", "RENDER"] as const;
export type TrackedAsset = (typeof ASSETS_TRACKED)[number];

/** Solana spot mints used for the spot leg (bought through Jupiter). */
export const SOLANA_SPOT: Record<TrackedAsset, { mint: string; label: string }> = {
  SOL: { mint: "So11111111111111111111111111111111111111112", label: "SOL" },
  BTC: { mint: "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij", label: "cbBTC" },
  ETH: { mint: "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs", label: "WETH (Wormhole)" },
  JUP: { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", label: "JUP" },
  JTO: { mint: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", label: "JTO" },
  PYTH: { mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", label: "PYTH" },
  BONK: { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", label: "BONK" },
  WIF: { mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", label: "WIF" },
  RAY: { mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", label: "RAY" },
  RENDER: { mint: "rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof", label: "RENDER" },
};

export const HOURS_PER_YEAR = 8760;

export interface Quote {
  asset: TrackedAsset;
  venue: Venue;
  symbol: string;
  price: number;
  /** Raw CoinGecko rate, percent per settlement. */
  ratePct: number;
  /** Percent per hour. */
  hourlyPct: number;
  aprPct: number;
  openInterest: number;
  volume24h: number;
  bidAskPct: number;
  basisPct: number;
  lastTradedAt: number;
}

/** Linear stablecoin-margined perps. Symbols vary by venue: BTCUSDT, BTC-USDT-SWAP, BTC_USDT, BTC-PERP, BTC. */
const STABLE_QUOTE = /(USDT|USDC|USD|PERP)/i;

export function venueFor(t: Pick<CgDerivativeTicker, "market" | "exchange_id">): Venue | null {
  const hay = `${t.market} ${t.exchange_id ?? ""}`;
  if (EXCLUDED_MARKETS.test(hay)) return null;
  return VENUES.find((v) => v.match.test(t.market) || (t.exchange_id ? v.match.test(t.exchange_id) : false)) ?? null;
}

/** Normalise the raw CoinGecko feed into comparable per-hour quotes. Keeps the deepest market per venue and asset. */
export function toQuotes(tickers: CgDerivativeTicker[], nowSec = Date.now() / 1000): Quote[] {
  const best = new Map<string, Quote>();
  for (const t of tickers) {
    if (t.contract_type !== "perpetual" || t.expired_at) continue;
    const asset = (t.index_id || "").toUpperCase().replace(/^1000+/, "") as TrackedAsset;
    if (!ASSETS_TRACKED.includes(asset)) continue;
    if (t.funding_rate === null || t.funding_rate === undefined || !Number.isFinite(Number(t.funding_rate))) continue;
    const sym = t.symbol.toUpperCase().replace(/[-_/ ]/g, "");
    const base = asset;
    const rest = sym.replace(/^1000+/, "").replace(base, "");
    // keep bare symbols ("SOL") and stablecoin quotes; skip coin-quoted pairs like ETHBTC
    if (rest && !STABLE_QUOTE.test(rest)) continue;
    if (nowSec - t.last_traded_at > 3600) continue; // stale
    const venue = venueFor(t);
    if (!venue) continue;
    const ratePct = Number(t.funding_rate);
    const hourlyPct = ratePct / venue.intervalH;
    // 1000BONKUSDT style contracts quote 1,000 tokens; bring the price back to one token
    const scale = /^1000+/.test(sym) ? Number(sym.match(/^1000+/)![0]) : 1;
    const q: Quote = {
      asset, venue, symbol: t.symbol, price: Number(t.price) / scale, ratePct, hourlyPct, aprPct: hourlyPct * HOURS_PER_YEAR,
      openInterest: Number(t.open_interest ?? 0), volume24h: Number(t.volume_24h ?? 0),
      bidAskPct: Math.max(0, Number(t.spread ?? 0)), basisPct: Number(t.basis ?? 0), lastTradedAt: t.last_traded_at * 1000,
    };
    const k = `${asset}:${venue.key}`;
    const prev = best.get(k);
    if (!prev || q.openInterest > prev.openInterest) best.set(k, q);
  }
  return [...best.values()];
}

export interface Assumptions {
  /** USD per leg. */
  notional: number;
  /** How long the pair is expected to stay open, in hours. Entry and exit costs are spread across this. */
  holdHours: number;
  /** Minimum open interest on each leg, USD. */
  minOpenInterest: number;
  /** Max share of a leg's open interest we would take. */
  maxOiShare: number;
}
export const DEFAULT_ASSUMPTIONS: Assumptions = { notional: 25_000, holdHours: 336, minOpenInterest: 2_000_000, maxOiShare: 0.01 };

export type Severity = "info" | "warn" | "block";
export interface Flag { level: Severity; text: string }

export interface Opportunity {
  id: string;
  type: "perp-perp" | "spot-perp";
  asset: TrackedAsset;
  short: Quote;
  long: Quote | null;
  spotLabel?: string;
  /** Funding earned per hour, percent of notional. */
  grossHourlyPct: number;
  grossAprPct: number;
  /** Round-trip cost (open + close both legs), percent of notional. */
  costPct: number;
  costBreakdown: { label: string; pct: number }[];
  /** Net over the holding period, annualised. */
  netAprPct: number;
  netUsd: number;
  breakevenHours: number;
  /** Price gap between the short and long leg at entry, percent. Positive helps (short is priced higher). */
  entryGapPct: number;
  flags: Flag[];
  tradable: boolean;
}

export interface SpotLeg { asset: TrackedAsset; poolName: string; dex: string; poolAddress: string; reserveUsd: number; totalReserveUsd: number; feePct: number; feeKnown?: boolean; volume24h: number }

/** Constant-product price impact for buying `usd` out of a pool holding `reserveUsd` (both sides). Upper bound for CLMM pools. */
export const cpmmImpactPct = (usd: number, reserveUsd: number) => (reserveUsd > 0 ? (usd / (reserveUsd / 2 + usd)) * 100 : 100);

function legFlags(q: Quote, a: Assumptions, side: "short" | "long"): Flag[] {
  const f: Flag[] = [];
  if (q.openInterest < a.minOpenInterest) f.push({ level: "block", text: `${q.venue.name} ${side} leg open interest under $${(a.minOpenInterest / 1e6).toFixed(0)}M` });
  else if (a.notional > q.openInterest * a.maxOiShare) f.push({ level: "warn", text: `Size is over ${a.maxOiShare * 100}% of ${q.venue.name} open interest` });
  if (q.bidAskPct > 0.1) f.push({ level: "warn", text: `Wide bid-ask on ${q.venue.name} (${q.bidAskPct.toFixed(2)}%)` });
  if (Math.abs(q.basisPct) > 0.5) f.push({ level: "warn", text: `${q.venue.name} perp is ${q.basisPct.toFixed(2)}% from index` });
  if (q.venue.kind === "CEX") f.push({ level: "info", text: `${q.venue.name} is custodial: funds sit with the exchange` });
  return f;
}

function finish(o: Omit<Opportunity, "netAprPct" | "netUsd" | "breakevenHours" | "tradable" | "grossAprPct">, a: Assumptions): Opportunity {
  const grossPeriod = o.grossHourlyPct * a.holdHours;
  const netPeriod = grossPeriod - o.costPct;
  const breakevenHours = o.grossHourlyPct > 0 ? o.costPct / o.grossHourlyPct : Infinity;
  const flags = [...o.flags];
  if (o.grossHourlyPct <= 0) flags.unshift({ level: "block", text: "No positive spread to collect" });
  else if (breakevenHours > a.holdHours) flags.unshift({ level: "block", text: `Costs take ${breakevenHours.toFixed(0)}h to earn back, longer than the ${a.holdHours}h hold` });
  else if (breakevenHours > a.holdHours / 2) flags.push({ level: "warn", text: `Breakeven after ${breakevenHours.toFixed(0)}h; a rate flip would leave a loss` });
  return {
    ...o, flags,
    grossAprPct: o.grossHourlyPct * HOURS_PER_YEAR,
    netAprPct: (netPeriod / a.holdHours) * HOURS_PER_YEAR,
    netUsd: (netPeriod / 100) * a.notional,
    breakevenHours,
    tradable: !flags.some((f) => f.level === "block") && netPeriod > 0,
  };
}

/** Best perp-vs-perp pair per asset: short where funding is highest, long where it is lowest. */
export function perpPerp(quotes: Quote[], a: Assumptions = DEFAULT_ASSUMPTIONS): Opportunity[] {
  const byAsset = new Map<TrackedAsset, Quote[]>();
  for (const q of quotes) byAsset.set(q.asset, [...(byAsset.get(q.asset) ?? []), q]);
  const out: Opportunity[] = [];
  for (const [asset, qs] of byAsset) {
    const ok = qs.filter((q) => q.openInterest >= a.minOpenInterest);
    if (ok.length < 2) continue;
    const short = ok.reduce((m, q) => (q.hourlyPct > m.hourlyPct ? q : m));
    const long = ok.filter((q) => q !== short).reduce((m, q) => (q.hourlyPct < m.hourlyPct ? q : m));
    const fees = 2 * short.venue.takerPct + 2 * long.venue.takerPct;
    const slip = short.bidAskPct + long.bidAskPct;
    out.push(finish({
      id: `pp:${asset}:${short.venue.key}:${long.venue.key}`, type: "perp-perp", asset, short, long,
      grossHourlyPct: short.hourlyPct - long.hourlyPct,
      costPct: fees + slip,
      costBreakdown: [{ label: "Taker fees, 4 fills", pct: fees }, { label: "Bid-ask, both legs", pct: slip }],
      entryGapPct: long.price > 0 ? ((short.price - long.price) / long.price) * 100 : 0,
      flags: [...legFlags(short, a, "short"), ...legFlags(long, a, "long")],
    }, a));
  }
  return out;
}

/** Cash-and-carry: short the perp paying the most funding, hold the same size of spot on Solana. */
export function spotPerp(quotes: Quote[], spot: Partial<Record<TrackedAsset, SpotLeg>>, a: Assumptions = DEFAULT_ASSUMPTIONS): Opportunity[] {
  const out: Opportunity[] = [];
  for (const asset of ASSETS_TRACKED) {
    const leg = spot[asset];
    const qs = quotes.filter((q) => q.asset === asset && q.openInterest >= a.minOpenInterest);
    if (!leg || !qs.length) continue;
    const short = qs.reduce((m, q) => (q.hourlyPct > m.hourlyPct ? q : m));
    const fees = 2 * short.venue.takerPct + 2 * leg.feePct;
    // Jupiter splits across pools, so impact is estimated against all Solana liquidity CoinGecko tracks for the token.
    const impact = 2 * cpmmImpactPct(a.notional, Math.max(leg.reserveUsd, leg.totalReserveUsd));
    const slip = short.bidAskPct;
    const flags = legFlags(short, a, "short");
    if (leg.reserveUsd < 1_000_000) flags.push({ level: "warn", text: `Thin Solana pool for ${SOLANA_SPOT[asset].label} ($${(leg.reserveUsd / 1e3).toFixed(0)}K)` });
    if (!leg.feeKnown) flags.push({ level: "info", text: `Pool fee not published; assumed ${leg.feePct}% per swap` });
    if (impact > 1) flags.push({ level: "block", text: `Spot price impact about ${impact.toFixed(2)}% round trip` });
    else if (impact > 0.3) flags.push({ level: "warn", text: `Spot price impact about ${impact.toFixed(2)}% round trip` });
    out.push(finish({
      id: `sp:${asset}:${short.venue.key}`, type: "spot-perp", asset, short, long: null, spotLabel: `${SOLANA_SPOT[asset].label} spot on ${leg.dex}`,
      grossHourlyPct: short.hourlyPct,
      costPct: fees + impact + slip,
      costBreakdown: [
        { label: "Perp taker fees, 2 fills", pct: 2 * short.venue.takerPct },
        { label: "Solana pool fees, 2 swaps", pct: 2 * leg.feePct },
        { label: "Spot price impact, upper bound", pct: impact },
        { label: "Perp bid-ask", pct: slip },
      ],
      entryGapPct: short.basisPct,
      flags,
    }, a));
  }
  return out;
}

export const rankOpportunities = (o: Opportunity[]) =>
  [...o].sort((x, y) => Number(y.tradable) - Number(x.tradable) || y.netAprPct - x.netAprPct);

/** Annualised volatility and a liquidation-safe leverage cap from hourly closes. */
export function hedgeRisk(closes: number[]) {
  if (closes.length < 24) return null;
  const r: number[] = [];
  for (let i = 1; i < closes.length; i++) if (closes[i - 1] > 0 && closes[i] > 0) r.push(Math.log(closes[i] / closes[i - 1]));
  const mean = r.reduce((s, x) => s + x, 0) / r.length;
  const sdH = Math.sqrt(r.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, r.length - 1));
  const dailySd = sdH * Math.sqrt(24);
  // Keep the short leg out of liquidation through a 4-sigma daily move, with 25% maintenance headroom.
  const move = 4 * dailySd;
  const maxLev = Math.max(1, Math.min(10, 0.75 / move));
  return { annualVolPct: sdH * Math.sqrt(HOURS_PER_YEAR) * 100, dailyMovePct: move * 100, maxLeverage: Math.floor(maxLev * 10) / 10 };
}

/**
 * Devnet keeper PnL model: what a hedged pair of `notionalUsd` would have earned over `hours`,
 * with entry and exit costs spread evenly over the holding period. Never negative-paid on-chain;
 * a negative result means the keeper skips the harvest.
 */
export function accruedPnl(o: Opportunity, notionalUsd: number, hours: number, a: Assumptions = DEFAULT_ASSUMPTIONS) {
  const perHour = o.grossHourlyPct - o.costPct / a.holdHours;
  return (perHour / 100) * notionalUsd * hours;
}
