/**
 * Seed both devnet vaults with test stablecoins so the keeper has assets to work with.
 * Claims from the program faucet when it is ready, then deposits.
 *   SEED_KEYPAIR=../janus-program/keys/keeper.json npm run seed:devnet -- 5000
 * Seeded deposits are ordinary deposits: they show on the Ledger and can be withdrawn like any other.
 */
import "./env";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { Connection, Keypair, sendAndConfirmTransaction, Transaction } from "@solana/web3.js";
import { ASSETS, faucetKind, RPC_URL, type AssetSymbol } from "../lib/config";
import { faucetReadyAt, fetchVault, instructions, toBase, tokenBalance } from "../lib/vault";

const amount = Number(process.argv.slice(2).find((a) => /^\d+(\.\d+)?$/.test(a)) ?? 5000);
const path = (process.env.SEED_KEYPAIR || process.env.SMOKE_KEYPAIR || "~/.config/solana/id.json").replace("~", homedir());
const user = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));
const conn = new Connection(process.env.SOLANA_RPC_URL || RPC_URL, "confirmed");
const send = (ixs: Parameters<Transaction["add"]>) => sendAndConfirmTransaction(conn, new Transaction().add(...ixs), [user], { commitment: "confirmed" });

console.log("wallet", user.publicKey.toBase58(), "seeding", amount, "per vault");
for (const sym of Object.keys(ASSETS) as AssetSymbol[]) {
  const mint = ASSETS[sym].mint;
  let bal = await tokenBalance(conn, user.publicKey, mint);
  if (bal < amount && faucetKind(sym) === "program" && (await faucetReadyAt(conn, user.publicKey, mint)) <= Date.now()) {
    console.log(`> faucet ${sym}`, await send([await instructions.faucet(conn, user.publicKey, sym)]));
    bal = await tokenBalance(conn, user.publicKey, mint);
  }
  if (bal < amount) { console.log(`skip ${sym}: balance ${bal} is below ${amount}${faucetKind(sym) === "circle" ? " (claim Circle devnet USDC at faucet.circle.com)" : ""}`); continue; }
  console.log(`> deposit ${amount} ${sym}`, await send(await instructions.deposit(conn, user.publicKey, sym, toBase(amount, ASSETS[sym].decimals))));
  const v = await fetchVault(conn, sym);
  console.log(`  ${sym} vault now holds ${v?.tvl} at ${v?.sharePrice} per ${ASSETS[sym].share}`);
}
