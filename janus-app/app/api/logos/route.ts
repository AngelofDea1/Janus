import { getCoinMeta, getCoinMetaBySymbols } from "@/lib/server/coingecko";
import { fail, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/**
 * CoinGecko logos.
 *   /api/logos?ids=usd-coin,tether        keyed by coin id
 *   /api/logos?symbols=SOL,JUP,FARTCOIN   keyed by upper-case symbol (top market cap token per symbol)
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const ids = (q.get("ids") || "").split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9-]{1,64}$/.test(s)).slice(0, 100);
  const symbols = (q.get("symbols") || "").split(",").map((s) => s.trim()).filter((s) => /^[A-Za-z0-9]{1,15}$/.test(s)).slice(0, 100);
  try {
    if (symbols.length) {
      const meta = await getCoinMetaBySymbols(symbols);
      return json(Object.fromEntries(Object.entries(meta).map(([k, m]) => [k, { symbol: k, name: m.name, image: m.image }])), 86_400);
    }
    if (!ids.length) return json({}, 3600);
    const meta = await getCoinMeta(ids);
    return json(Object.fromEntries(Object.values(meta).map((m) => [m.id, { symbol: m.symbol.toUpperCase(), name: m.name, image: m.image }])), 86_400);
  } catch (e) {
    return fail(e);
  }
}
