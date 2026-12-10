import { VENUES, toQuotes, venueFor } from "@/lib/funding";
import { getDerivatives } from "@/lib/server/coingecko";
import { fail, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Transparency: which CoinGecko markets on Solana perp DEXes are used, and which are ignored. Public data only. */
export async function GET() {
  try {
    const tickers = await getDerivatives();
    const solana = tickers.filter((t) => venueFor(t));
    const used = new Set(toQuotes(solana).map((q) => `${q.venue.key}|${q.symbol}`));
    const venues = VENUES.map((v) => {
      const mine = solana.filter((t) => venueFor(t)?.key === v.key);
      return {
        venue: v.name, verified: v.verified, intervalH: v.intervalH, coingeckoMarketNames: [...new Set(mine.map((t) => t.market))],
        tickers: mine.length, used: mine.filter((t) => used.has(`${v.key}|${t.symbol}`)).length,
        sample: mine.slice(0, 6).map((t) => ({ symbol: t.symbol, index: t.index_id, coin: t.coin_id ?? null, funding: t.funding_rate, oi: t.open_interest })),
      };
    });
    const solanaLike = [...new Set(tickers.map((t) => t.market))].filter((m) => /pacifica|phoenix|gmx|gmtrade|bullet|drift|jupiter|solana|backpack|bulk|velocity/i.test(m));
    return json({ totalTickers: tickers.length, venues, otherSolanaLikeMarkets: solanaLike }, 300);
  } catch (e) {
    return fail(e);
  }
}
