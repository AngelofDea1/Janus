/**
 * Give the devnet mints their wallet names and logos (run once, after the program upgrade):
 *   npx tsx scripts/set-token-metadata-devnet.ts keys/deployer.json
 * Skips any mint that already has metadata.
 */
import { Connection, Keypair, PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { readFileSync } from "node:fs";
import { setTokenMetadataIx, metadataPda, readMetadata, TOKENS } from "./token-metadata.ts";

const dep = JSON.parse(readFileSync(new URL("../deployment.devnet.json", import.meta.url), "utf8"));
const conn = new Connection(process.env.RPC_URL || "https://api.devnet.solana.com", "confirmed");
const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(process.argv[2] || "keys/deployer.json", "utf8"))));
const programId = new PublicKey(dep.programId);
const T = TOKENS(process.env.SITE_URL || "https://www.janushq.xyz");

async function main() {
  const jobs = [
    { mint: dep.assets.USDC.mint, meta: T.USDC },
    { mint: dep.assets.USDT.mint, meta: T.USDT },
    { mint: dep.assets.USDC.shareMint, vault: dep.assets.USDC.vault, meta: T.jUSDC },
    { mint: dep.assets.USDT.shareMint, vault: dep.assets.USDT.vault, meta: T.jUSDT },
  ];
  for (const j of jobs) {
    const mint = new PublicKey(j.mint);
    if (await conn.getAccountInfo(metadataPda(mint))) { console.log("already set:", j.meta.symbol); continue; }
    const sig = await sendAndConfirmTransaction(conn, new Transaction().add(setTokenMetadataIx({ programId, admin: admin.publicKey, mint, vault: j.vault ? new PublicKey(j.vault) : undefined, ...j.meta })), [admin]);
    const md = readMetadata((await conn.getAccountInfo(metadataPda(mint)))!.data);
    console.log(`set ${md.symbol} · ${md.name} · ${md.uri} · ${sig}`);
  }
}
main().catch((e) => { console.error(e?.message ?? e); process.exit(1); });
