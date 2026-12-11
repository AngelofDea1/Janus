/**
 * The keeper's live perp leg on Pacifica.
 *
 * When the pair the keeper picks has a Pacifica leg, the keeper holds that leg as a real position on Pacifica
 * (testnet by default): a short when Pacifica pays the short side, a long when Pacifica is the cheap side of a
 * perp-perp pair. When the pick changes, it closes what no longer matches and opens the new leg. If the pick's
 * Pacifica market has too little liquidity to fill the leg (common on testnet), it uses the next passing pair that
 * does, and says so in `note`. Orders are
 * signed by an API agent key, so the server never holds the account's wallet key.
 */
import type { Opportunity } from "../funding";
import { depthUsd, loadPacifica, marketOrder, markets, PACIFICA_APP, PACIFICA_NETWORK, positions, prices, toLots, type PacificaMarket, type PacificaPosition } from "./pacifica";

/**
 * Size of the Pacifica leg: the same deployed capital the harvest maths uses (deployRatio x vault TVL), capped so the
 * testnet account's margin is never strained. PACIFICA_HEDGE_MAX_USD sets the cap.
 */
export const HEDGE_MAX_USD = Number(process.env.PACIFICA_HEDGE_MAX_USD || 8_000);
/** Rebalance only when the held size drifts more than this share from the target, to avoid churning fees. */
const RESIZE_BAND = 0.2;

export interface HedgeState {
  enabled: boolean;
  network: string;
  app: string;
  account: string | null;
  target: { symbol: string; side: "bid" | "ask"; usd: number; deployedUsd: number; route?: string } | null;
  orders: { symbol: string; side: "bid" | "ask"; amount: string; reduceOnly: boolean; orderId?: number; error?: string }[];
  positions: (PacificaPosition & { mark?: number; usd?: number; upnl?: number })[];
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
  try {
    const [pos, px] = await Promise.all([positions(creds.account), prices().catch(() => [])]);
    return { ...base, positions: pos.map((p) => withMark(p, Number(px.find((x) => x.symbol === p.symbol)?.mark))) };
  }
  catch (e) { return { ...base, note: e instanceof Error ? e.message : "Could not read Pacifica positions" }; }
}

const withMark = (p: PacificaPosition, mark: number) => {
  if (!(mark > 0)) return p;
  const amt = Number(p.amount), sign = p.side === "bid" ? 1 : -1;
  return { ...p, mark, usd: amt * mark, upnl: sign * (mark - Number(p.entry_price)) * amt };
};

type Candidate = Pick<Opportunity, "short" | "long"> & { route?: string };

/**
 * Bring the Pacifica account in line with the keeper's picks, sized to the vault's deployed capital. `picks` are the
 * passing pairs in the keeper's order; the first whose Pacifica market can fill the leg is held. Never throws.
 */
export async function syncHedge(picks: Candidate[], dryRun: boolean, deployedUsd = 0): Promise<HedgeState> {
  const state = await hedgeStatus();
  const creds = loadPacifica();
  if (!creds || state.note) return state;
  try {
    const [mkts, px] = await Promise.all([markets(), prices()]);
    const usdFor = (m: PacificaMarket) => Math.max(Math.min(deployedUsd, HEDGE_MAX_USD), Number(m.min_order_size) * 1.1);
    const skipped: string[] = [];
    let target: HedgeState["target"] = null, market: PacificaMarket | undefined;
    for (const c of picks) {
      const leg = pacificaLeg(c);
      if (!leg) continue;
      const m = mkts.find((x) => x.symbol === leg.symbol);
      if (!m) { skipped.push(`${leg.symbol} is not listed`); continue; }
      const held = state.positions.some((p) => p.symbol === leg.symbol && p.side === leg.side);
      const depth = await depthUsd(leg.symbol, leg.side).catch(() => 0);
      if (!held && depth < usdFor(m)) { skipped.push(`${leg.symbol} has $${Math.round(depth).toLocaleString("en-US")} of depth`); continue; }
      target = { ...leg, usd: usdFor(m), deployedUsd, route: c.route }; market = m; break;
    }
    if (skipped.length) state.note = `Skipped on Pacifica ${PACIFICA_NETWORK}: ${skipped.join("; ")}`;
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
    // open the target leg, or resize it when it has drifted from the vault's deployed capital
    if (target && market) {
      const mark = Number(px.find((p) => p.symbol === target.symbol)?.mark);
      const held = state.positions.find((p) => p.symbol === target.symbol && p.side === target.side);
      if (!(mark > 0)) state.note = `No Pacifica price for ${target.symbol}`;
      else {
        const want = target.usd / mark, have = held ? Number(held.amount) : 0, diff = want - have;
        const minLot = Number(market.min_order_size) / mark;
        if (Math.abs(diff) > Math.max(want * RESIZE_BAND, minLot)) {
          const add = diff > 0;
          await act(target.symbol, add ? target.side : target.side === "bid" ? "ask" : "bid", toLots(Math.abs(diff), market.lot_size), !add);
        }
      }
    }
    if (!dryRun && state.orders.length) {
      await new Promise((r) => setTimeout(r, 1500)); // Pacifica updates positions a moment after the fill
      const fresh = await positions(creds.account).catch(() => null);
      if (fresh) state.positions = fresh.map((p) => withMark(p, Number(px.find((x) => x.symbol === p.symbol)?.mark)));
    }
  } catch (e) {
    state.note = e instanceof Error ? e.message.slice(0, 200) : String(e);
  }
  return state;
}
