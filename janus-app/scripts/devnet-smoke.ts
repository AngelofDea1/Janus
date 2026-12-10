/**
 * End-to-end check against the live devnet program with a real wallet:
 * faucet -> deposit -> request withdrawal -> wait for the delay -> claim.
 *   SMOKE_KEYPAIR=~/.config/solana/id.json npm run smoke:devnet
 * The wallet needs about 0.05 devnet SOL for fees and rent.
 */
import "./env";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, sendAndConfirmTransaction, Transaction } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { ASSETS, faucetKind, RPC_URL } from "../lib/config";
import { faucetReadyAt, fetchUserRequests, fetchVault, instructions, toBase, tokenBalance, vaultPda } from "../lib/vault";

const path = (process.env.SMOKE_KEYPAIR || "~/.config/solana/id.json").replace("~", homedir());
const user = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));
const conn = new Connection(process.env.SOLANA_RPC_URL || RPC_URL, "confirmed");
const sym = "USDC" as const;
const send = (ixs: Parameters<Transaction["add"]>) => sendAndConfirmTransaction(conn, new Transaction().add(...ixs), [user], { commitment: "confirmed" });
const step = (s: string) => console.log(`\n> ${s}`);

console.log("wallet", user.publicKey.toBase58(), (await conn.getBalance(user.publicKey)) / LAMPORTS_PER_SOL, "SOL");
const mint = ASSETS[sym].mint;

if (faucetKind(sym) === "program" && (await faucetReadyAt(conn, user.publicKey, mint)) <= Date.now()) {
  step("faucet");
  console.log(await send([await instructions.faucet(conn, user.publicKey, sym)]));
}
const bal = await tokenBalance(conn, user.publicKey, mint);
console.log("test USDC balance", bal);

const before = (await fetchVault(conn, sym))!;
const shareAta = getAssociatedTokenAddressSync(new PublicKey(before.shareMint), user.publicKey);
const sharesHeld = async () => Number((await conn.getTokenAccountBalance(shareAta).catch(() => ({ value: { amount: "0" } }))).value.amount);
const held = await sharesHeld();
step(`deposit 10 USDC at share price ${before.sharePrice}`);
console.log(await send(await instructions.deposit(conn, user.publicKey, sym, toBase(10, 6))));

// withdraw only the shares this run minted, so any existing position of this wallet stays in the vault
const shares = (await sharesHeld()) - held;
step(`request withdrawal of the ${shares / 1e6} ${ASSETS[sym].share} just minted`);
console.log(await send([await instructions.requestWithdrawal(conn, user.publicKey, sym, toBase(shares / 1e6, 6))]));

const req = (await fetchUserRequests(conn, user.publicKey, vaultPda(mint), 6)).sort((a, b) => b.unlockTime - a.unlockTime)[0];
const wait = Math.max(0, req.unlockTime - Date.now()) + 3000;
step(`waiting ${Math.round(wait / 1000)}s for the withdrawal delay`);
await new Promise((r) => setTimeout(r, wait));

step(`claim ${req.assets} USDC`);
console.log(await send([await instructions.completeWithdrawal(conn, user.publicKey, sym, new PublicKey(req.address))]));
console.log("\nfinal test USDC balance", await tokenBalance(conn, user.publicKey, mint));
