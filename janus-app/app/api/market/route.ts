import { getMarket, serialiseMarket } from "@/lib/server/market";
import { coingeckoConfigured } from "@/lib/server/coingecko";
import { fail, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Live funding, basis and liquidity from CoinGecko, ranked into hedged pairs net of costs. */
export async function GET(req: Request) {
  if (!coingeckoConfigured()) return json({ error: "COINGECKO_API_KEY is not set on the server" }, 0, 503);
  const q = new URL(req.url).searchParams;
  const num = (k: string, lo: number, hi: number) => {
    const v = Number(q.get(k));
    return Number.isFinite(v) && v > 0 ? Math.min(hi, Math.max(lo, v)) : undefined;
  };
  try {
    const m = await getMarket({ notional: num("notional", 100, 10_000_000), holdHours: num("hold", 1, 24 * 90) });
    return json(serialiseMarket(m), 30);
  } catch (e) {
    return fail(e);
  }
}
