/**
 * The keeper's live perp leg on Pacifica.
 *
 * When the pair the keeper picks has a Pacifica leg, the keeper holds that leg as a real position on Pacifica
 * (testnet by default): a short when Pacifica pays the short side, a long when Pacifica is the cheap side of a
 * perp-perp pair. When the pick changes, it closes what no longer matches and opens the new leg. Orders are
 * signed by an API agent key, so the server never holds the account's wallet key.
 */
import type { Opportunity } from "../funding";
import { loadPacifica, marketOrder, markets, PACIFICA_APP, PACIFICA_NETWORK, positions, prices, toLots, type PacificaPosition } from "./pacifica";

/** USD size of the Pacifica leg. Testnet funds are free, so this is about showing real fills, not sizing risk. */
export const HEDGE_USD = Number(process.env.PACIFICA_HEDGE_USD || 500);

export interface HedgeState {
  enabled: boolean;
  network: string;
  app: string;
  account: string | null;
  target: { symbol: string; side: "bid" | "ask"; usd: number } | null;
  orders: { symbol: string; side: "bid" | "ask"; amount: string; reduceOnly: boolean; orderId?: number; error?: string }[];
  positions: PacificaPosition[];
  note?: string;
}

/** The Pacifica leg of a pair, if it has one: Pacifica's own market symbol and the side to hold. */
export function pacificaLeg(o: Pick<Opportunity, "short" | "long">): { symbol: string; side: "bid" | "ask" } | null {
  const sym = (s: string) => s.replace(/[-_/]PERP.*$/i, "").replace(/[-/]USDC?$/i, "");
  if (o.short.venue.key === "pacifica") return { symbol: sym(o.short.symbol), side: "ask" };
  if (o.long?.venue.key === "pacifica") return { symbol: sym(o.long.symbol), side: "bid" };
  return null;
}

/** Read-only view of the hedge account, for status pages. */
export async function hedgeStatus(): Promise<HedgeState> {
  const creds = loadPacifica();
  const base: HedgeState = { enabled: Boolean(creds), network: PACIFICA_NETWORK, app: PACIFICA_APP, account: creds?.account ?? null, target: null, orders: [], positions: [] };
  if (!creds) return { ...base, note: "PACIFICA_ACCOUNT and PACIFICA_AGENT_KEY are not set; the perp leg is simulated" };
  try { return { ...base, positions: await positions(creds.account) }; }
  catch (e) { return { ...base, note: e instanceof Error ? e.message : "Could not read Pacifica positions" }; }
}

/** Bring the Pacifica account in line with the keeper's pick. Never throws: problems are reported in the state. */
export async function syncHedge(pick: Pick<Opportunity, "short" | "long"> | null, dryRun: boolean): Promise<HedgeState> {
  const state = await hedgeStatus();
  const creds = loadPacifica();
  if (!creds || state.note) return state;
  try {
    const leg = pick ? pacificaLeg(pick) : null;
    const [mkts, px] = await Promise.all([markets(), prices()]);
    const market = leg ? mkts.find((m) => m.symbol === leg.symbol) : undefined;
    if (leg && !market) state.note = `${leg.symbol} is not listed on Pacifica ${PACIFICA_NETWORK}; holding no leg`;
    const target = leg && market ? { ...leg, usd: Math.max(HEDGE_USD, Number(market.min_order_size) * 1.1) } : null;
    state.target = target;

    const act = async (symbol: string, side: "bid" | "ask", amount: string, reduceOnly: boolean) => {
      const o: HedgeState["orders"][number] = { symbol, side, amount, reduceOnly };
      if (!dryRun) {
        try { o.orderId = (await marketOrder(creds, { symbol, amount, side, reduceOnly })).order_id; }
        catch (e) { o.error = e instanceof Error ? e.message.slice(0, 200) : String(e); }
      }
      state.orders.push(o);
    };

    // close anything that is not the target leg
    for (const p of state.positions) {
      if (target && p.symbol === target.symbol && p.side === target.side) continue;
      await act(p.symbol, p.side === "ask" ? "bid" : "ask", p.amount, true);
    }
    // open the target leg if it is not already held
    if (target && market && !state.positions.some((p) => p.symbol === target.symbol && p.side === target.side)) {
      const mark = Number(px.find((p) => p.symbol === target.symbol)?.mark);
      if (!(mark > 0)) state.note = `No Pacifica price for ${target.symbol}`;
      else await act(target.symbol, target.side, toLots(target.usd / mark, market.lot_size), false);
    }
    if (!dryRun && state.orders.length) state.positions = await positions(creds.account).catch(() => state.positions);
  } catch (e) {
    state.note = e instanceof Error ? e.message.slice(0, 200) : String(e);
  }
  return state;
}
