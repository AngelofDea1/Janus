import { NextResponse } from "next/server";
import { sampleRates } from "@/lib/sample-data";

export const revalidate = 30;
const KEEPER_URL = process.env.KEEPER_URL || "http://localhost:3002";

// Keeper publishes the live per-venue funding table; sample rows until then.
export async function GET() {
  try {
    const r = await fetch(`${KEEPER_URL}/rates`, { signal: AbortSignal.timeout(2500), next: { revalidate: 30 } });
    if (r.ok) {
      const j = await r.json();
      if (Array.isArray(j.rates) && j.rates.length) return NextResponse.json({ demo: false, rates: j.rates });
    }
  } catch { /* keeper offline */ }
  return NextResponse.json({ demo: true, rates: sampleRates });
}
