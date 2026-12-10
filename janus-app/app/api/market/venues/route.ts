import { VENUES, toQuotes } from "@/lib/funding";
import { getDerivativeExchangeIds, getExchangeTickers, getSolanaDexes } from "@/lib/server/coingecko";
import { fail, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Transparency: which Solana perp DEXes CoinGecko tracks, how many of their markets Janus uses, and the Solana spot DEXes it scans. */
export async function GET() {
  try {
    const ids = await getDerivativeExchangeIds();
    const perps = await Promise.all(VENUES.map(async (v) => {
      const ex = ids.find((e) => v.match.test(e.name) || v.match.test(e.id));
      if (!ex) return { venue: v.name, coingeckoId: null, listed: false };
      const { detail, tickers } = await getExchangeTickers(ex.id);
      const used = toQuotes(tickers);
      return {
        venue: v.name, coingeckoId: ex.id, listed: true, verified: v.verified, intervalH: v.intervalH, image: detail.image,
        markets: tickers.length, used: used.length,
        sample: used.slice(0, 5).map((q) => ({ asset: q.asset, symbol: q.symbol, ratePct: q.ratePct, aprPct: q.aprPct, oi: q.openInterest })),
      };
    }));
    const spot = await getSolanaDexes().catch(() => []);
    const otherSolanaLike = ids.filter((e) => /solana|pacifica|phoenix|gmtrade|bullet|bulk|backpack|drift|jupiter|adrena|flash/i.test(`${e.id} ${e.name}`)).map((e) => `${e.name} (${e.id})`);
    return json({ perpDexes: perps, spotDexes: spot.map((d) => d.name), coingeckoSolanaLikeExchanges: otherSolanaLike }, 300);
  } catch (e) {
    return fail(e);
  }
}
