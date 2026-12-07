import { NextResponse } from "next/server";
import { sampleExecutions } from "@/lib/sample-data";

export const revalidate = 10;
const KEEPER_URL = process.env.KEEPER_URL || "http://localhost:3002";

export async function GET() {
  try {
    const r = await fetch(`${KEEPER_URL}/executions`, { signal: AbortSignal.timeout(2500), next: { revalidate: 10 } });
    if (r.ok) {
      const j = await r.json();
      if (Array.isArray(j.executions) && j.executions.length) {
        return NextResponse.json({ success: true, demo: false, executions: j.executions });
      }
    }
  } catch {
    /* keeper offline → sample */
  }
  return NextResponse.json({ success: true, demo: true, executions: sampleExecutions() });
}
