import { NextResponse } from "next/server";
import { tick } from "@/lib/server/keeper";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Runs one keeper cycle. Protected by CRON_SECRET (Vercel Cron and the GitHub Action send it as a Bearer token).
 * ?dry=1 computes what would be harvested without sending anything.
 */
async function handle(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const dryRun = new URL(req.url).searchParams.get("dry") === "1";
  try {
    const r = await tick({ dryRun });
    return NextResponse.json(r, { status: r.ok ? 200 : 500, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
export const GET = handle;
export const POST = handle;
