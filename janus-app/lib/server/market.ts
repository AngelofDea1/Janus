import {
  DEFAULT_ASSUMPTIONS, HOURS_PER_YEAR, VENUES, perpPerp, rankOpportunities, spotPerp, toQuotes,
  type Assumptions, type Opportunity, type Quote, type SpotLeg,
} from "../funding";
import { fillPoolFees, getCoinMeta, getDerivativeExchangeIds, getExchangeTickers, getSolanaDexes, getSolanaMints, getSpotLeg, getXStocks } from "./coingecko";
import { assetName, fallbackLogo, kindOf, type AssetKind } from "../assets";

export interface TokenInfo { asset: string; coinId: string | null; kind: AssetKind; name: string; image: string | null; price: number | null; change24h: number | null; mint: string | null; spotLabel: string | null }
export interface VenueInfo { key: string; name: string; intervalH: number; takerPct: number; verified: boolean; note: string; image: string | null; url: string | null; markets: number; openInterestUsd: number }

export interface MarketSnapshot {
  updatedAt: number;
  assumptions: Assumptions;
  quotes: Quote[];
  opportunities: Opportunity[];
  tokens: Record<string, TokenInfo>;
  venues: VenueInfo[];
  stats: { tokens: number; markets: number; withSpot: number; oiWeightedAprPct: number; openInterestUsd: number; spotDexes: number };
  spotDexes: string[];
  source: "CoinGecko";
}

/** How many tokens get a spot-leg lookup per refresh (deepest perps first). */
const SPOT_LOOKUPS = 60;

export async function getMarket(a: Partial<Assumptions> = {}): Promise<MarketSnapshot> {
  const clean = Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined && Number.isFinite(v))) as Partial<Assumptions>;
  const assumptions = { ...DEFAULT_ASSUMPTIONS, ...clean };

  // every Solana perp DEX CoinGecko tracks, with its full market list
  const ids = await getDerivativeExchangeIds();
  const found = VENUES.map((v) => ({ v, ex: ids.find((e) => v.match.test(e.name) || v.match.test(e.id)) })).filter((x) => x.ex);
  const pulled = await Promise.all(found.map(async ({ v, ex }) => {
    try { return { v, id: ex!.id, ...(await getExchangeTickers(ex!.id)) }; } catch { return null; }
  }));
  const ok = pulled.filter((x): x is NonNullable<typeof x> => x !== null);
  const quotes = toQuotes(ok.flatMap((x) => x.tickers));
  const spotDexes = await getSolanaDexes().catch(() => []);

  // token universe: every asset listed on a Solana perp DEX, deepest first
  const oiByAsset = new Map<string, { oi: number; coinId: string | null }>();
  for (const q of quotes) {
    const cur = oiByAsset.get(q.asset) ?? { oi: 0, coinId: q.coinId };
    oiByAsset.set(q.asset, { oi: cur.oi + q.openInterest, coinId: cur.coinId ?? q.coinId });
  }
  const assets = [...oiByAsset.entries()].sort((x, y) => y[1].oi - x[1].oi);
  const coinIds = assets.map(([, v]) => v.coinId).filter((x): x is string => Boolean(x));

  // tokenized stocks and ETFs: CoinGecko tracks their xStock versions on Solana (NVDAx, SPYx...), which give a logo and a Solana spot leg
  const metaFirst = await getCoinMeta(coinIds).catch(() => ({} as Record<string, { image?: string }>));
  const needX = assets.filter(([a, v]) => !(v.coinId && metaFirst[v.coinId]?.image) && ["stock", "index"].includes(kindOf(a, false))).map(([a]) => a);
  const xstocks = await getXStocks(needX).catch(() => ({} as Awaited<ReturnType<typeof getXStocks>>));
  for (const [a, v] of assets) if (xstocks[a] && !(v.coinId && metaFirst[v.coinId]?.image)) v.coinId = xstocks[a].id;
  const allIds = assets.map(([, v]) => v.coinId).filter((x): x is string => Boolean(x));
  const [meta, mints] = await Promise.all([getCoinMeta(allIds).catch(() => ({})), getSolanaMints(allIds).catch(() => ({} as Record<string, string>))]);

  // spot legs on Solana DEXes for the deepest tokens that exist on Solana
  const spot: Record<string, SpotLeg | undefined> = {};
  const withMint = assets.filter(([, v]) => v.coinId && mints[v.coinId]).slice(0, SPOT_LOOKUPS);
  await Promise.all(withMint.map(async ([asset, v]) => {
    try { spot[asset] = (await getSpotLeg(asset, mints[v.coinId!])) ?? undefined; } catch { /* skip */ }
  }));
  await fillPoolFees(Object.values(spot).filter(Boolean) as SpotLeg[]);

  const opportunities = rankOpportunities([...spotPerp(quotes, spot, assumptions), ...perpPerp(quotes, assumptions)]);

  const tokens: Record<string, TokenInfo> = {};
  for (const [asset, v] of assets) {
    const m = v.coinId ? (meta as Record<string, { name: string; image: string; current_price: number | null; price_change_percentage_24h: number | null }>)[v.coinId] : undefined;
    const x = xstocks[asset];
    const kind: AssetKind = x ? (kindOf(asset, false) === "index" ? "index" : "stock") : kindOf(asset, Boolean(m));
    tokens[asset] = {
      asset, coinId: v.coinId, kind, name: x ? x.name.replace(/\s*xStock$/i, "") : m?.name ?? assetName(asset, kind), image: m?.image ?? fallbackLogo(asset, kind),
      price: m?.current_price ?? null, change24h: m?.price_change_percentage_24h ?? null,
      mint: v.coinId ? mints[v.coinId] ?? null : null, spotLabel: x ? x.symbol : null,
    };
  }

  const venues: VenueInfo[] = ok.map(({ v, detail }) => {
    const mine = quotes.filter((q) => q.venue.key === v.key);
    return { key: v.key, name: v.name, intervalH: v.intervalH, takerPct: v.takerPct, verified: v.verified, note: v.note, image: detail.image ?? null, url: detail.url ?? null, markets: mine.length, openInterestUsd: mine.reduce((s, q) => s + q.openInterest, 0) };
  }).filter((v) => v.markets > 0);

  const totalOi = quotes.reduce((s, q) => s + q.openInterest, 0);
  return {
    updatedAt: Date.now(), assumptions, quotes, opportunities, tokens, venues,
    stats: {
      tokens: assets.length, markets: quotes.length, withSpot: Object.values(spot).filter(Boolean).length,
      oiWeightedAprPct: totalOi > 0 ? quotes.reduce((s, q) => s + q.hourlyPct * HOURS_PER_YEAR * q.openInterest, 0) / totalOi : 0,
      openInterestUsd: totalOi, spotDexes: spotDexes.length,
    },
    spotDexes: spotDexes.map((d) => d.name),
    source: "CoinGecko",
  };
}

const venueOut = (v: Quote["venue"]) => ({ key: v.key, name: v.name, intervalH: v.intervalH, takerPct: v.takerPct, verified: v.verified });

/** JSON-safe copy (RegExp and Infinity do not serialise). */
export const serialiseMarket = (m: MarketSnapshot) => ({
  ...m,
  quotes: m.quotes.map((q) => ({ ...q, venue: venueOut(q.venue) })),
  opportunities: m.opportunities.map((o) => ({
    ...o,
    breakevenHours: Number.isFinite(o.breakevenHours) ? o.breakevenHours : null,
    short: { ...o.short, venue: venueOut(o.short.venue) },
    long: o.long ? { ...o.long, venue: venueOut(o.long.venue) } : null,
  })),
});
