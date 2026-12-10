/**
 * Funding-rate maths for a Solana-only strategy. Pure functions, shared by the API routes, the keeper and the tests.
 *
 * Both legs live on Solana:
 *  - the short leg is a perpetual on a Solana perp DEX (Pacifica, Phoenix, GMTrade, Bullet),
 *  - the long leg is spot bought through Jupiter from Solana DEX pools (Raydium, Orca, Meteora...),
 *    or a long perp on another Solana perp DEX.
 *
 * Units, so the numbers stay right:
 *  - CoinGecko `/derivatives` returns `funding_rate` as a PERCENT per settlement (0.0043 = 0.0043%).
 *  - Venues settle on different clocks. Every rate is converted to percent PER HOUR before comparing,
 *    then annualised with 8,760 hours.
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
  /** Settlement interval in hours. */
  intervalH: number;
  /** Base-tier taker fee, percent per fill. */
  takerPct: number;
  /** How CoinGecko names the market. */
  match: RegExp;
  /** Interval and fee confirmed from the venue's own docs. The keeper only trades verified venues. */
  verified: boolean;
  note: string;
}

/** Solana perpetual DEXes. Anything else in the CoinGecko feed is ignored. */
export const VENUES: Venue[] = [
  { key: "pacifica", name: "Pacifica", intervalH: 1, takerPct: 0.04, match: /pacifica/i, verified: true, note: "Order book with on-chain settlement on Solana. Funding settles hourly." },
  { key: "phoenix", name: "Phoenix", intervalH: 1, takerPct: 0.035, match: /^phoenix/i, verified: true, note: "Non-custodial order book on Solana. Funding settles hourly; 3.5 bps taker." },
  { key: "gmtrade", name: "GMTrade", intervalH: 1, takerPct: 0.06, match: /gmx.*solana|gmtrade/i, verified: false, note: "GMX-style pools on Solana. Funding is continuous and paired with a borrow fee, so its rate is not comparable one to one. Watch only." },
  { key: "bullet", name: "Bullet", intervalH: 1, takerPct: 0.04, match: /^bullet/i, verified: false, note: "Solana order book. Interval not yet confirmed. Watch only." },
  { key: "bulk", name: "BULK", intervalH: 1, takerPct: 0.04, match: /^bulk/i, verified: false, note: "Solana perp exchange. Interval not yet confirmed. Watch only." },
];

/** Never route to these. Drift was exploited on 1 April 2026; Jupiter Perps has no funding rate. */
export const EXCLUDED_MARKETS = /drift|velocity|jupiter|flash|adrena|zeta/i;

export const HOURS_PER_YEAR = 8760;

/** Used when a venue reports no bid-ask (0 or missing): close to Pacifica's median across its markets. */
export const DEFAULT_BID_ASK_PCT = 0.05;

/** Well-known Solana mints, used when CoinGecko's platform map has no Solana address (BTC, ETH, SOL). */
export const SOLANA_MINT_OVERRIDES: Record<string, { mint: string; label: string }> = {
  bitcoin: { mint: "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij", label: "cbBTC" },
  ethereum: { mint: "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs", label: "WETH" },
  solana: { mint: "So11111111111111111111111111111111111111112", label: "SOL" },
};

export interface Quote {
  asset: string;
  coinId: string | null;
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
  /** True when the venue did not report a spread and DEFAULT_BID_ASK_PCT is used. */
  bidAskAssumed: boolean;
  basisPct: number;
  lastTradedAt: number;
}

/** Linear stablecoin-margined perps. Symbols vary: SOL/USDC, SOLUSDC, SOL-PERP, SOL. */
const STABLE_QUOTE = /(USDT|USDC|USD|PERP)/i;

export function venueFor(t: Pick<CgDerivativeTicker, "market" | "exchange_id">): Venue | null {
  const hay = `${t.market} ${t.exchange_id ?? ""}`;
  if (EXCLUDED_MARKETS.test(hay)) return null;
  return VENUES.find((v) => v.match.test(t.market) || (t.exchange_id ? v.match.test(t.exchange_id) : false)) ?? null;
}

/** "1000BONK" and "kBONK" quote 1,000 tokens; strip the multiplier, keep real names like KAITO. */
const normAsset = (s: string) => s.replace(/^k(?=[A-Z])/, "").toUpperCase().replace(/^1000+/, "");

/** Normalise the raw CoinGecko feed into comparable per-hour quotes on Solana venues. Keeps the deepest market per venue and asset. */
export function toQuotes(tickers: CgDerivativeTicker[], nowSec = Date.now() / 1000): Quote[] {
  const best = new Map<string, Quote>();
  for (const t of tickers) {
    if (t.contract_type !== "perpetual" || t.expired_at) continue;
    if (t.funding_rate === null || t.funding_rate === undefined || !Number.isFinite(Number(t.funding_rate))) continue;
    if (nowSec - t.last_traded_at > 3 * 3600) continue; // stale
    const venue = venueFor(t);
    if (!venue) continue;
    const asset = normAsset(t.index_id || "");
    if (!asset) continue;
    const sym = t.symbol.toUpperCase().replace(/[-_/ ]/g, "");
    const rest = sym.replace(/^1000+/, "").replace(asset, "");
    if (rest && !STABLE_QUOTE.test(rest)) continue;
    const scale = /^1000+/.test(sym) ? Number(sym.match(/^1000+/)![0]) : /^k[A-Z]/.test(t.symbol) || /^k[A-Z]/.test(t.index_id || "") ? 1000 : 1;
    const ratePct = Number(t.funding_rate);
    const hourlyPct = ratePct / venue.intervalH;
    const q: Quote = {
      asset, coinId: t.coin_id ?? null, venue, symbol: t.symbol, price: Number(t.price) / scale, ratePct, hourlyPct,
      aprPct: hourlyPct * HOURS_PER_YEAR,
      openInterest: Number(t.open_interest ?? 0), volume24h: Number(t.volume_24h ?? 0),
      bidAskPct: Number(t.spread) > 0 ? Number(t.spread) : DEFAULT_BID_ASK_PCT, bidAskAssumed: !(Number(t.spread) > 0), basisPct: Number(t.basis ?? 0), lastTradedAt: t.last_traded_at * 1000,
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
  /** Expected holding period, hours. Entry and exit costs are spread across it. */
  holdHours: number;
  /** Minimum open interest on a perp leg, USD. */
  minOpenInterest: number;
  /** Max share of a perp leg's open interest we would take. */
  maxOiShare: number;
}
export const DEFAULT_ASSUMPTIONS: Assumptions = { notional: 10_000, holdHours: 336, minOpenInterest: 100_000, maxOiShare: 0.02 };

export type Severity = "info" | "warn" | "block";
export interface Flag { level: Severity; text: string }

export interface SpotLeg {
  asset: string; poolName: string; dex: string; poolAddress: string; reserveUsd: number; totalReserveUsd: number; feePct: number; feeKnown?: boolean; volume24h: number;
  /** Deepest stablecoin pools across Solana DEXes, for display. */
  pools?: { dex: string; name: string; address: string; reserveUsd: number }[];
  /** How many Solana DEXes list the token at all. */
  dexCount?: number;
}

export interface Opportunity {
  id: string;
  type: "spot-perp" | "perp-perp";
  asset: string;
  short: Quote;
  long: Quote | null;
  spot: SpotLeg | null;
  /** Funding earned per hour, percent of notional. */
  grossHourlyPct: number;
  grossAprPct: number;
  /** Round-trip cost (open + close both legs), percent of notional. */
  costPct: number;
  costBreakdown: { label: string; pct: number }[];
  netAprPct: number;
  netUsd: number;
  breakevenHours: number;
  /** Price gap between the short and long leg at entry, percent. Positive helps. */
  entryGapPct: number;
  flags: Flag[];
  tradable: boolean;
  /** Every perp leg is on a venue whose interval and fees are confirmed. */
  verified: boolean;
}

/** Constant-product price impact for buying `usd` out of `reserveUsd` of liquidity (both sides). Upper bound for concentrated pools. */
export const cpmmImpactPct = (usd: number, reserveUsd: number) => (reserveUsd > 0 ? (usd / (reserveUsd / 2 + usd)) * 100 : 100);

function legFlags(q: Quote, a: Assumptions, side: "short" | "long"): Flag[] {
  const f: Flag[] = [];
  if (q.openInterest < a.minOpenInterest) f.push({ level: "block", text: `${q.venue.name} ${side} leg has under $${Math.round(a.minOpenInterest / 1e3)}K open interest` });
  else if (a.notional > q.openInterest * a.maxOiShare) f.push({ level: "warn", text: `Size is over ${a.maxOiShare * 100}% of ${q.venue.name} open interest` });
  if (q.bidAskPct > 0.15) f.push({ level: "warn", text: `Wide bid-ask on ${q.venue.name} (${q.bidAskPct.toFixed(2)}%)` });
  if (Math.abs(q.basisPct) > 0.5) f.push({ level: "warn", text: `${q.venue.name} perp is ${q.basisPct.toFixed(2)}% from its index` });
  if (q.bidAskAssumed) f.push({ level: "info", text: `${q.venue.name} reports no bid-ask for this market; ${DEFAULT_BID_ASK_PCT}% assumed` });
  if (!q.venue.verified) f.push({ level: "info", text: `${q.venue.name} is watch only: its funding is not yet verified as comparable, so the keeper does not trade it` });
  return f;
}

function finish(o: Omit<Opportunity, "netAprPct" | "netUsd" | "breakevenHours" | "tradable" | "grossAprPct">, a: Assumptions): Opportunity {
  const grossPeriod = o.grossHourlyPct * a.holdHours;
  const netPeriod = grossPeriod - o.costPct;
  const breakevenHours = o.grossHourlyPct > 0 ? o.costPct / o.grossHourlyPct : Infinity;
  const flags = [...o.flags];
  if (o.grossHourlyPct <= 0) flags.unshift({ level: "block", text: "Funding does not pay the short side right now" });
  else if (breakevenHours > a.holdHours) flags.unshift({ level: "block", text: `Costs take ${breakevenHours < 1e4 ? breakevenHours.toFixed(0) : "10,000+"}h to earn back, longer than the ${Math.round(a.holdHours / 24)}-day hold` });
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

/** Cash-and-carry: short the Solana perp paying the most funding, hold the same size of spot bought on Solana DEXes. */
export function spotPerp(quotes: Quote[], spot: Record<string, SpotLeg | undefined>, a: Assumptions = DEFAULT_ASSUMPTIONS): Opportunity[] {
  const byAsset = group(quotes);
  const out: Opportunity[] = [];
  for (const [asset, qs] of byAsset) {
    const leg = spot[asset];
    if (!leg) continue;
    for (const short of shortCandidates(qs)) {
      const fees = 2 * short.venue.takerPct + 2 * leg.feePct;
      const impact = 2 * cpmmImpactPct(a.notional, Math.max(leg.reserveUsd, leg.totalReserveUsd));
      const flags = legFlags(short, a, "short");
      if (leg.reserveUsd < 250_000) flags.push({ level: "warn", text: `Thin Solana pool for ${asset} ($${Math.round(leg.reserveUsd / 1e3)}K)` });
      if (!leg.feeKnown) flags.push({ level: "info", text: `Pool fee not published; assumed ${leg.feePct}% per swap` });
      if (impact > 1) flags.push({ level: "block", text: `Spot price impact about ${impact.toFixed(2)}% round trip` });
      else if (impact > 0.3) flags.push({ level: "warn", text: `Spot price impact about ${impact.toFixed(2)}% round trip` });
      out.push(finish({
        id: `sp:${asset}:${short.venue.key}`, type: "spot-perp", asset, short, long: null, spot: leg,
        grossHourlyPct: short.hourlyPct,
        costPct: fees + impact + short.bidAskPct,
        costBreakdown: [
          { label: `${short.venue.name} taker fee, 2 fills`, pct: 2 * short.venue.takerPct },
          { label: `${leg.dex} pool fee, 2 swaps`, pct: 2 * leg.feePct },
          { label: "Spot price impact, upper bound", pct: impact },
          { label: `${short.venue.name} bid-ask`, pct: short.bidAskPct },
        ],
        entryGapPct: short.basisPct,
        flags,
        verified: short.venue.verified,
      }, a));
    }
  }
  return out;
}

/** Perp vs perp between two Solana perp DEXes: short where funding is highest, long where it is lowest. */
export function perpPerp(quotes: Quote[], a: Assumptions = DEFAULT_ASSUMPTIONS): Opportunity[] {
  const out: Opportunity[] = [];
  for (const [asset, qs] of group(quotes)) {
    for (const [short, long] of perpCandidates(qs)) {
      const fees = 2 * short.venue.takerPct + 2 * long.venue.takerPct;
      const slip = short.bidAskPct + long.bidAskPct;
      out.push(finish({
        id: `pp:${asset}:${short.venue.key}:${long.venue.key}`, type: "perp-perp", asset, short, long, spot: null,
        grossHourlyPct: short.hourlyPct - long.hourlyPct,
        costPct: fees + slip,
        costBreakdown: [{ label: "Taker fees, 4 fills", pct: fees }, { label: "Bid-ask, both legs", pct: slip }],
        entryGapPct: long.price > 0 ? ((short.price - long.price) / long.price) * 100 : 0,
        flags: [...legFlags(short, a, "short"), ...legFlags(long, a, "long")],
        verified: short.venue.verified && long.venue.verified,
      }, a));
    }
  }
  return out;
}

const highest = (qs: Quote[]) => qs.reduce((m, q) => (q.hourlyPct > m.hourlyPct ? q : m));
const lowest = (qs: Quote[]) => qs.reduce((m, q) => (q.hourlyPct < m.hourlyPct ? q : m));

/**
 * Short legs to price for one token: the best rate on any venue, and the best rate on a verified venue
 * when those differ. Without the second, a watch-only venue paying slightly more would hide the route
 * the keeper is allowed to trade.
 */
function shortCandidates(qs: Quote[]): Quote[] {
  const best = highest(qs);
  const verified = qs.filter((q) => q.venue.verified);
  const bestVerified = verified.length ? highest(verified) : null;
  return bestVerified && bestVerified !== best ? [best, bestVerified] : [best];
}

/** Perp-perp legs for one token: the widest spread on any venues, plus the widest between verified venues when different. */
function perpCandidates(qs: Quote[]): [Quote, Quote][] {
  const widest = (list: Quote[]): [Quote, Quote] | null => {
    if (list.length < 2) return null;
    const short = highest(list);
    return [short, lowest(list.filter((q) => q !== short))];
  };
  const any = widest(qs);
  const ver = widest(qs.filter((q) => q.venue.verified));
  const out: [Quote, Quote][] = [];
  if (any) out.push(any);
  if (ver && !(any && ver[0] === any[0] && ver[1] === any[1])) out.push(ver);
  return out;
}

function group(quotes: Quote[]) {
  const m = new Map<string, Quote[]>();
  for (const q of quotes) m.set(q.asset, [...(m.get(q.asset) ?? []), q]);
  return m;
}

/** Pairs the keeper can trade first, then passing watch-only pairs, then the rest, each by net APR. */
export function rankOpportunities(o: Opportunity[]) {
  return [...o].sort((x, y) => Number(y.tradable && y.verified) - Number(x.tradable && x.verified) || Number(y.tradable) - Number(x.tradable) || y.netAprPct - x.netAprPct);
}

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
  const maxLev = Math.max(1, Math.min(10, move > 0 ? 0.75 / move : 10));
  return { annualVolPct: sdH * Math.sqrt(HOURS_PER_YEAR) * 100, dailyMovePct: move * 100, maxLeverage: Math.floor(maxLev * 10) / 10 };
}

/** What a hedged pair of `notionalUsd` earns over `hours`, with entry and exit costs spread evenly over the hold. */
export function accruedPnl(o: Pick<Opportunity, "grossHourlyPct" | "costPct">, notionalUsd: number, hours: number, a: Assumptions = DEFAULT_ASSUMPTIONS) {
  const perHour = o.grossHourlyPct - o.costPct / a.holdHours;
  return (perHour / 100) * notionalUsd * hours;
}

/**
 * Round-trip cost of a pair at a given size, percent of size. Fees and bid-ask scale linearly, so only spot
 * price impact changes with size: it is recomputed against the same Solana pool liquidity the scanner used.
 */
/** The fields the calculator needs; plain data so it also works on the serialised market sent to the browser. */
export interface Priceable {
  type: Opportunity["type"];
  short: { openInterest: number; bidAskPct: number; venue: { takerPct: number } };
  long: { openInterest: number } | null;
  spot: Pick<SpotLeg, "reserveUsd" | "totalReserveUsd" | "feePct"> | null;
  grossHourlyPct: number;
  costPct: number;
}

export function costPctAt(o: Priceable, notional: number) {
  if (o.type !== "spot-perp" || !o.spot) return { costPct: o.costPct, impactPct: 0 };
  const leg = o.spot;
  const impactPct = 2 * cpmmImpactPct(notional, Math.max(leg.reserveUsd, leg.totalReserveUsd));
  return { costPct: 2 * o.short.venue.takerPct + 2 * leg.feePct + o.short.bidAskPct + impactPct, impactPct };
}

/**
 * Position calculator: holding a pair of `notional` per leg for `hours` at today's funding.
 * Funding accrues linearly on the notional; costs are paid once for the full round trip.
 */
export function projectPosition(o: Priceable, notional: number, hours: number) {
  const { costPct, impactPct } = costPctAt(o, notional);
  const funding = (o.grossHourlyPct / 100) * notional * hours;
  const costs = (costPct / 100) * notional;
  const net = funding - costs;
  const oiShare = Math.max(notional / Math.max(o.short.openInterest, 1), o.long ? notional / Math.max(o.long.openInterest, 1) : 0);
  return {
    funding, costs, net, costPct, impactPct, oiShare,
    netAprPct: hours > 0 && notional > 0 ? (net / notional) * (HOURS_PER_YEAR / hours) * 100 : 0,
    perDay: (o.grossHourlyPct / 100) * notional * 24,
    breakevenHours: o.grossHourlyPct > 0 ? costPct / o.grossHourlyPct : Infinity,
  };
}
