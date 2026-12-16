import { NextResponse } from "next/server";
import { PROGRAM_ID } from "@/lib/config";
import { forwardRpc } from "@/lib/server/chain";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * RPC relay for the browser. The page talks to this route instead of a keyed RPC URL, so the key stays on the
 * server. Only the methods the site and wallet flows use are passed on, and getProgramAccounts only for the
 * Janus program, so the relay can't be used as a free general-purpose RPC.
 */
const ALLOWED = new Set([
  "getAccountInfo", "getMultipleAccounts", "getBalance", "getTokenAccountBalance", "getTokenSupply",
  "getTokenAccountsByOwner", "getProgramAccounts", "getLatestBlockhash", "isBlockhashValid", "getBlockHeight",
  "getSlot", "getEpochInfo", "getSignatureStatuses", "getSignaturesForAddress", "getTransaction",
  "sendTransaction", "simulateTransaction", "getFeeForMessage", "getMinimumBalanceForRentExemption",
  "getRecentPrioritizationFees", "getGenesisHash", "getVersion", "getHealth",
]);
const MAX_BODY = 256 * 1024;
const MAX_BATCH = 20;

// A loose per-instance limit per client address; enough to stop one visitor from draining the RPC plan.
const WINDOW_MS = 60_000, PER_WINDOW = 300;
const hits = new Map<string, { start: number; n: number }>();
function limited(ip: string, cost: number) {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h.start > WINDOW_MS) { hits.set(ip, { start: now, n: cost }); if (hits.size > 5000) hits.clear(); return false; }
  h.n += cost;
  return h.n > PER_WINDOW;
}

interface RpcCall { jsonrpc?: string; id?: unknown; method?: unknown; params?: unknown }
const programId = PROGRAM_ID.toBase58();

function check(c: RpcCall): string | null {
  if (!c || typeof c !== "object" || typeof c.method !== "string") return "Invalid request";
  if (!ALLOWED.has(c.method)) return `Method ${c.method} is not available through this relay`;
  if (c.method === "getProgramAccounts" && !(Array.isArray(c.params) && c.params[0] === programId)) return "getProgramAccounts is only available for the Janus program";
  return null;
}

const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > MAX_BODY) return NextResponse.json(rpcError(null, -32600, "Request too large"), { status: 413 });
  let parsed: RpcCall | RpcCall[];
  try { parsed = JSON.parse(text); } catch { return NextResponse.json(rpcError(null, -32700, "Parse error"), { status: 400 }); }
  const calls = Array.isArray(parsed) ? parsed : [parsed];
  if (!calls.length || calls.length > MAX_BATCH) return NextResponse.json(rpcError(null, -32600, "Batch too large"), { status: 400 });
  for (const c of calls) {
    const problem = check(c);
    if (problem) return NextResponse.json(Array.isArray(parsed) ? calls.map((x) => rpcError(x?.id, -32601, problem)) : rpcError(c?.id, -32601, problem), { status: 403 });
  }
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (limited(ip, calls.length)) return NextResponse.json(rpcError((calls[0] as RpcCall)?.id, 429, "Too many requests, slow down"), { status: 429, headers: { "retry-after": "30" } });
  try {
    const res = await forwardRpc(text);
    return new NextResponse(await res.text(), { status: res.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch {
    return NextResponse.json(rpcError((calls[0] as RpcCall)?.id, -32603, "The Solana RPC did not answer"), { status: 502 });
  }
}
