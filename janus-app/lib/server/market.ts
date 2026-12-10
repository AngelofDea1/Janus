import {
  DEFAULT_ASSUMPTIONS, VENUES, perpPerp, rankOpportunities, spotPerp, toQuotes,
  type Assumptions, type Opportunity, type Quote, type SpotLeg, type TrackedAsset,
} from "../funding";
import { getDerivatives, getSpotLegs } from "./coingecko";

export interface MarketSnapshot {
  updatedAt: number;
  assumptions: Assumptions;
  quotes: Quote[];
  opportunities: Opportunity[];
  spot: Partial<Record<TrackedAsset, SpotLeg>>;
  venues: typeof VENUES;
  source: "CoinGecko";
}

export async function getMarket(a: Partial<Assumptions> = {}): Promise<MarketSnapshot> {
  // drop undefined keys so they never override the defaults
  const clean = Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined && Number.isFinite(v))) as Partial<Assumptions>;
  const assumptions = { ...DEFAULT_ASSUMPTIONS, ...clean };
  const [tickers, spot] = await Promise.all([getDerivatives(), getSpotLegs().catch(() => ({}))]);
  const quotes = toQuotes(tickers);
  const opportunities = rankOpportunities([...perpPerp(quotes, assumptions), ...spotPerp(quotes, spot, assumptions)]);
  return { updatedAt: Date.now(), assumptions, quotes, opportunities, spot, venues: VENUES, source: "CoinGecko" };
}

/** JSON-safe copy (RegExp in venues does not serialise). */
export const serialiseMarket = (m: MarketSnapshot) => ({
  ...m,
  venues: m.venues.map(({ match: _m, ...v }) => v), // eslint-disable-line @typescript-eslint/no-unused-vars
  quotes: m.quotes.map((q) => ({ ...q, venue: { key: q.venue.key, name: q.venue.name, kind: q.venue.kind, intervalH: q.venue.intervalH, takerPct: q.venue.takerPct } })),
  opportunities: m.opportunities.map((o) => ({
    ...o,
    breakevenHours: Number.isFinite(o.breakevenHours) ? o.breakevenHours : null,
    short: { ...o.short, venue: { key: o.short.venue.key, name: o.short.venue.name, kind: o.short.venue.kind, intervalH: o.short.venue.intervalH, takerPct: o.short.venue.takerPct } },
    long: o.long ? { ...o.long, venue: { key: o.long.venue.key, name: o.long.venue.name, kind: o.long.venue.kind, intervalH: o.long.venue.intervalH, takerPct: o.long.venue.takerPct } } : null,
  })),
});
