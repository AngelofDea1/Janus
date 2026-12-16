import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { ASSET_LIST } from "@/lib/config";
import { fetchConfig } from "@/lib/vault";
import { serverConnection } from "@/lib/server/chain";
import { KEEPER_RULES, tick } from "@/lib/server/keeper";
import { fail, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

let last: { at: number; body: unknown } | null = null;
const TTL = 5 * 60_000;

/** Public view of the keeper: its key, balances, rules and what it would do on the next cycle (dry run). */
export async function GET() {
  // The dry run reads the chain and the market; it only changes when the keeper runs, so reuse it for 5 minutes.
  if (last && Date.now() - last.at < TTL) return json(last.body, 300);
  try {
    const conn = serverConnection();
    const config = await fetchConfig(conn);
    const key = new PublicKey(config.keeper);
    const [sol, balances, next] = await Promise.all([
      conn.getBalance(key),
      Promise.all(ASSET_LIST.map(async (a) => {
        try { return { asset: a.symbol, amount: (await conn.getTokenAccountBalance(getAssociatedTokenAddressSync(a.mint, key))).value.uiAmount ?? 0 }; }
        catch { return { asset: a.symbol, amount: 0 }; }
      })),
      tick({ dryRun: true }).catch((e) => ({ error: e instanceof Error ? e.message : String(e) })),
    ]);
    const body = { keeper: config.keeper, sol: sol / LAMPORTS_PER_SOL, balances, rules: KEEPER_RULES, next };
    last = { at: Date.now(), body };
    return json(body, 300);
  } catch (e) {
    if (last) return json(last.body, 60);
    return fail(e);
  }
}
