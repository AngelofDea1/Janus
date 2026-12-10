import { getCoinMeta } from "@/lib/server/coingecko";
import { fail, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Logos for CoinGecko coin ids: /api/logos?ids=usd-coin,tether */
export async function GET(req: Request) {
  const ids = (new URL(req.url).searchParams.get("ids") || "").split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9-]{1,64}$/.test(s)).slice(0, 50);
  if (!ids.length) return json({}, 3600);
  try {
    const meta = await getCoinMeta(ids);
    return json(Object.fromEntries(Object.values(meta).map((m) => [m.id, { symbol: m.symbol.toUpperCase(), name: m.name, image: m.image }])), 86_400);
  } catch (e) {
    return fail(e);
  }
}
