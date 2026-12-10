import { ASSETS_TRACKED, hedgeRisk, type TrackedAsset } from "@/lib/funding";
import { getPoolHourlyCloses, getSpotLegs } from "@/lib/server/coingecko";
import { fail, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** 30 days of hourly prices from the asset's deepest Solana pool, with volatility and a safe leverage cap for the short leg. */
export async function GET(req: Request) {
  const asset = (new URL(req.url).searchParams.get("asset") || "SOL").toUpperCase() as TrackedAsset;
  if (!ASSETS_TRACKED.includes(asset)) return json({ error: "Unknown asset" }, 0, 400);
  try {
    const leg = (await getSpotLegs())[asset];
    if (!leg) return json({ asset, leg: null, series: [], risk: null }, 300);
    const series = await getPoolHourlyCloses(leg.poolAddress, 720);
    return json({ asset, leg, series, risk: hedgeRisk(series.map((p) => p.c)) }, 900);
  } catch (e) {
    return fail(e);
  }
}
