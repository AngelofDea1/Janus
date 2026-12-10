import { NextResponse } from "next/server";
import { CoinGeckoError } from "./coingecko";

/** JSON with CDN caching: browsers and Vercel's edge share one upstream call per window. */
export const json = (body: unknown, sMaxAge = 30, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": `public, s-maxage=${sMaxAge}, stale-while-revalidate=${sMaxAge * 4}` } });

export function fail(e: unknown) {
  const status = e instanceof CoinGeckoError ? (e.status === 429 ? 429 : 502) : 502;
  const message = e instanceof Error ? e.message : "Upstream error";
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}
