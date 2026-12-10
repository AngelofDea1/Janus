/**
 * Create the vault for Circle's devnet USDC (one-time, admin only), with the same cap and withdrawal delay
 * as the existing USDC vault. Then set NEXT_PUBLIC_JANUS_USDC_MINT=4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU.
 *   ADMIN_KEYPAIR=../janus-program/keys/deployer.json npm run vault:circle
 */
import "./env";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { Connection, Keypair, PublicKey, sendAndConfirmTransaction, Transaction } from "@solana/web3.js";
import { CIRCLE_DEVNET_USDC, LEGACY_MINTS, RPC_URL } from "../lib/config";
import { configPda, getProgram, insurancePda, shareMintPda, vaultPda, vaultTokensPda } from "../lib/vault";

const path = (process.env.ADMIN_KEYPAIR || "../janus-program/keys/deployer.json").replace("~", homedir());
const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));
const conn = new Connection(process.env.SOLANA_RPC_URL || RPC_URL, "confirmed");
const program = getProgram(conn);
const mint = new PublicKey(CIRCLE_DEVNET_USDC);
const vault = vaultPda(mint);

const config = await program.account.config.fetch(configPda());
if (!config.admin.equals(admin.publicKey)) { console.error(`This key is not the program admin (${config.admin.toBase58()}).`); process.exit(1); }
if (await conn.getAccountInfo(vault)) { console.log("Circle USDC vault already exists:", vault.toBase58()); process.exit(0); }

const old = await program.account.vault.fetch(vaultPda(LEGACY_MINTS[0].mint));
console.log(`creating vault for Circle USDC ${mint.toBase58()} (cap ${old.vaultCap.toString()}, delay ${old.withdrawalDelay.toString()}s)`);
const ix = await program.methods
  .initializeVault(old.vaultCap, old.withdrawalDelay, old.estimatedApyBps)
  .accountsPartial({ admin: admin.publicKey, config: configPda(), assetMint: mint, vault, shareMint: shareMintPda(vault), vaultTokens: vaultTokensPda(vault), insuranceTokens: insurancePda(vault) })
  .instruction();
console.log("signature", await sendAndConfirmTransaction(conn, new Transaction().add(ix), [admin], { commitment: "confirmed" }));
console.log("vault", vault.toBase58());
console.log("\nNow set NEXT_PUBLIC_JANUS_USDC_MINT=" + mint.toBase58() + " on Vercel and in .env.local, and redeploy.");
