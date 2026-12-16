import { getEvents } from "@/lib/server/chain";
import { getCoinMetaBySymbols } from "@/lib/server/coingecko";
import { fail, json } from "@/lib/server/http";
import { ASSETS, LEGACY_MINTS } from "@/lib/config";
import { vaultPda } from "@/lib/vault";

export const dynamic = "force-dynamic";

const VAULT_SYMBOL = Object.fromEntries([...LEGACY_MINTS, ...Object.values(ASSETS)].map((a) => [vaultPda(a.mint).toBase58(), a.symbol]));
const routeAsset = (route: string) => (route.match(/^([A-Za-z0-9]+)/)?.[1] ?? "").toUpperCase();

/**
 * Decoded program events, newest first, each with the asset it concerns and that asset's CoinGecko logo,
 * so the ledger renders with logos in one request. ?kind=YieldHarvested&user=<address> to filter.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const kind = q.get("kind"), user = q.get("user");
  try {
    let ev = (await getEvents(300)).filter((e) => e.kind !== "FaucetClaimed");
    if (kind) ev = ev.filter((e) => e.kind === kind);
    if (user) ev = ev.filter((e) => "user" in e && e.user === user);
    ev = ev.slice(0, 200);
    const rows = ev.map((e) => {
      const symbol = "vault" in e ? VAULT_SYMBOL[e.vault] ?? "" : "";
      return { ...e, symbol, asset: e.kind === "YieldHarvested" ? routeAsset(e.route) || symbol : symbol };
    });
    const logos = await getCoinMetaBySymbols([...new Set(rows.map((r) => r.asset).filter(Boolean))]).catch(() => ({} as Record<string, { image: string }>));
    return json({ events: rows.map((r) => ({ ...r, image: logos[r.asset]?.image ?? null })) }, user ? 15 : 60);
  } catch (e) {
    return fail(e);
  }
}
