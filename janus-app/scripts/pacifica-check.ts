/**
 * Check the Pacifica setup from your machine before the keeper uses it.
 *   npm run pacifica:check              read account, balance and positions
 *   npm run pacifica:check -- --trade   also open and close a small SOL short to prove the agent key can trade
 * Reads PACIFICA_ACCOUNT, PACIFICA_AGENT_KEY and PACIFICA_NETWORK from .env.local.
 */
import "./env";
import { accountInfo, loadPacifica, marketOrder, markets, PACIFICA_API, positions, prices, toLots } from "../lib/server/pacifica";

const creds = loadPacifica();
if (!creds) { console.error("Set PACIFICA_ACCOUNT and PACIFICA_AGENT_KEY in .env.local first."); process.exit(1); }
console.log("api      ", PACIFICA_API);
console.log("account  ", creds.account);
console.log("agent key", creds.agent.publicKey.toBase58());
console.log("account info", JSON.stringify(await accountInfo(creds.account).catch((e) => String(e))));
console.log("positions", JSON.stringify(await positions(creds.account)));

if (process.argv.includes("--trade")) {
  const [m, px] = await Promise.all([markets(), prices()]);
  const sol = m.find((x) => x.symbol === "SOL")!;
  const mark = Number(px.find((x) => x.symbol === "SOL")!.mark);
  const amount = toLots((Number(sol.min_order_size) * 1.5) / mark, sol.lot_size);
  console.log(`\n> open short ${amount} SOL at ~${mark}`);
  console.log(await marketOrder(creds, { symbol: "SOL", amount, side: "ask", reduceOnly: false }));
  await new Promise((r) => setTimeout(r, 2000));
  console.log("positions", JSON.stringify(await positions(creds.account)));
  console.log(`> close it`);
  console.log(await marketOrder(creds, { symbol: "SOL", amount, side: "bid", reduceOnly: true }));
}
