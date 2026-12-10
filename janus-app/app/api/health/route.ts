import { NextResponse } from "next/server";
import { CLUSTER, PROGRAM_ID } from "@/lib/config";
import { coingeckoConfigured } from "@/lib/server/coingecko";
import { loadKeeper } from "@/lib/server/keeper";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    cluster: CLUSTER, program: PROGRAM_ID.toBase58(),
    coingecko: coingeckoConfigured(), keeperKey: Boolean(loadKeeper()), cronSecret: Boolean(process.env.CRON_SECRET),
  });
}
