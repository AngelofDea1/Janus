/**
 * One-time devnet setup for the Janus vault program. Safe to re-run: skips anything that already exists.
 *   npm run setup:devnet
 * Admin  = ~/.config/solana/id.json (your deploy wallet)
 * Keeper = keys/keeper.json
 * Writes deployment.devnet.json and prints the .env lines for janus-app and janus-keeper.
 */
import anchor from "@coral-xyz/anchor";
const { BN } = anchor;
import {
  Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction,
} from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotent, getAccount } from "@solana/spl-token";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const RPC = process.env.RPC_URL || "https://api.devnet.solana.com";
const connection = new Connection(RPC, "confirmed");
const loadKp = (p: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(p, "utf8"))));

const admin = loadKp(process.env.ADMIN_KEYPAIR || join(homedir(), ".config/solana/id.json"));
const keeper = loadKp(new URL("../keys/keeper.json", import.meta.url).pathname);
const idl = JSON.parse(readFileSync(new URL("../target/idl/janus_vault.json", import.meta.url), "utf8"));
const provider = new anchor.AnchorProvider(connection, new anchor.Wallet(admin), { commitment: "confirmed" });
const program = new anchor.Program(idl, provider) as any;
const pid: PublicKey = program.programId;
const enc = (s: string) => Buffer.from(s);
const pda = (...seeds: Buffer[]) => PublicKey.findProgramAddressSync(seeds, pid)[0];
const exists = async (k: PublicKey) => (await connection.getAccountInfo(k)) !== null;

const ASSETS = ["USDC", "USDT"];
const DECIMALS = 6;
const VAULT_CAP = new BN(1_000_000_000).mul(new BN(10 ** DECIMALS)); // 1B per vault
const WITHDRAWAL_DELAY_SECS = new BN(120); // short delay so the queue is demo-able on devnet
const EST_APY_BPS = 2500; // 25%
const INSURANCE_FEE_BPS = 500; // 5% of harvested yield
const KEEPER_SOL = 0.5;
const KEEPER_YIELD_FUND = new BN(50_000).mul(new BN(10 ** DECIMALS));

async function main() {
  console.log("Program :", pid.toBase58());
  console.log("Admin   :", admin.publicKey.toBase58());
  console.log("Keeper  :", keeper.publicKey.toBase58());
  if (!(await exists(pid))) throw new Error("Program not deployed on this cluster yet. Run `anchor deploy` first.");

  const config = pda(enc("config"));
  if (await exists(config)) console.log("• config already exists");
  else {
    const sig = await program.methods.initializeConfig(keeper.publicKey, INSURANCE_FEE_BPS).accounts({ admin: admin.publicKey }).rpc();
    console.log("✓ config initialised", sig);
  }

  const out: any = { cluster: "devnet", programId: pid.toBase58(), config: config.toBase58(), admin: admin.publicKey.toBase58(), keeper: keeper.publicKey.toBase58(), assets: {} };

  for (const sym of ASSETS) {
    const mint = pda(enc("test_mint"), enc(sym));
    if (await exists(mint)) console.log(`• ${sym} test mint already exists`);
    else {
      const sig = await program.methods.createTestMint(sym, DECIMALS).accounts({ admin: admin.publicKey }).rpc();
      console.log(`✓ ${sym} test mint created`, sig);
    }

    const vault = pda(enc("vault"), mint.toBuffer());
    if (await exists(vault)) console.log(`• ${sym} vault already exists`);
    else {
      const sig = await program.methods
        .initializeVault(VAULT_CAP, WITHDRAWAL_DELAY_SECS, EST_APY_BPS)
        .accounts({ admin: admin.publicKey, assetMint: mint })
        .rpc();
      console.log(`✓ ${sym} vault created`, sig);
    }
    const v = await program.account.vault.fetch(vault);

    // fund the keeper's yield wallet with test tokens so harvest_yield has something to send
    const keeperAta = await createAssociatedTokenAccountIdempotent(connection, admin, mint, keeper.publicKey);
    const bal = (await getAccount(connection, keeperAta)).amount;
    if (bal < BigInt(KEEPER_YIELD_FUND.toString()) / 2n) {
      const sig = await program.methods.adminMint(KEEPER_YIELD_FUND).accounts({ admin: admin.publicKey, mint, destination: keeperAta }).rpc();
      console.log(`✓ keeper funded with 50,000 test ${sym}`, sig);
    } else console.log(`• keeper already holds test ${sym}`);

    out.assets[sym] = {
      mint: mint.toBase58(), vault: vault.toBase58(), shareMint: v.shareMint.toBase58(),
      vaultTokens: v.vaultTokens.toBase58(), insuranceTokens: v.insuranceTokens.toBase58(), keeperTokenAccount: keeperAta.toBase58(),
    };
  }

  // keeper needs SOL for fees
  const keeperSol = await connection.getBalance(keeper.publicKey);
  if (keeperSol < 0.1 * LAMPORTS_PER_SOL) {
    const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: keeper.publicKey, lamports: KEEPER_SOL * LAMPORTS_PER_SOL }));
    const sig = await sendAndConfirmTransaction(connection, tx, [admin]);
    console.log(`✓ sent ${KEEPER_SOL} SOL to keeper`, sig);
  } else console.log("• keeper already has SOL");

  const file = new URL("../deployment.devnet.json", import.meta.url).pathname;
  writeFileSync(file, JSON.stringify(out, null, 2));
  console.log("\nSaved", file);
  console.log("\n# janus-app/.env.local");
  console.log(`NEXT_PUBLIC_JANUS_PROGRAM_ID=${out.programId}`);
  console.log(`NEXT_PUBLIC_JANUS_VAULT_PDA=${out.assets.USDC.vault}`);
  console.log(`NEXT_PUBLIC_JANUS_USDC_MINT=${out.assets.USDC.mint}`);
  console.log(`NEXT_PUBLIC_JANUS_USDT_MINT=${out.assets.USDT.mint}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
