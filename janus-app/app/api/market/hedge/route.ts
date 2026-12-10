import { hedgeRisk } from "@/lib/funding";
import { getPoolHourlyCloses } from "@/lib/server/coingecko";
import { fail, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** 30 days of hourly prices for a Solana pool, with volatility and a safe leverage cap for the short leg. ?pool=<address> */
export async function GET(req: Request) {
  const pool = new URL(req.url).searchParams.get("pool") || "";
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(pool)) return json({ error: "Pass a Solana pool address" }, 0, 400);
  try {
    const series = await getPoolHourlyCloses(pool, 720);
    return json({ series, risk: hedgeRisk(series.map((p) => p.c)) }, 900);
  } catch (e) {
    return fail(e);
  }
}
