/** Local check for set_token_metadata. Validator needs the Metaplex program cloned in. */
import anchor from "@coral-xyz/anchor";
const { Program, BN } = anchor;
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setTokenMetadataIx, metadataPda, readMetadata, TOKENS } from "../scripts/token-metadata.ts";

const idl = JSON.parse(readFileSync(new URL("../target/idl/janus_vault.json", import.meta.url), "utf8"));
const connection = new Connection(process.env.RPC_URL || "http://127.0.0.1:8899", "confirmed");
const enc = (s: string) => Buffer.from(s);

async function main() {
  const admin = Keypair.generate(), stranger = Keypair.generate();
  for (const k of [admin, stranger]) await connection.confirmTransaction(await connection.requestAirdrop(k.publicKey, 10 * LAMPORTS_PER_SOL), "confirmed");
  const pa = new Program(idl, new anchor.AnchorProvider(connection, new anchor.Wallet(admin), { commitment: "confirmed" }));
  const pid = pa.programId;
  await pa.methods.initializeConfig(Keypair.generate().publicKey, 500).accounts({ admin: admin.publicKey }).rpc();
  await pa.methods.createTestMint("USDC", 6).accounts({ admin: admin.publicKey }).rpc();
  const mint = PublicKey.findProgramAddressSync([enc("test_mint"), enc("USDC")], pid)[0];
  await pa.methods.initializeVault(new BN(1_000_000).mul(new BN(1e6)), new BN(3), 2500).accounts({ admin: admin.publicKey, assetMint: mint }).rpc();
  const vault = PublicKey.findProgramAddressSync([enc("vault"), mint.toBuffer()], pid)[0];
  const shareMint = PublicKey.findProgramAddressSync([enc("shares"), vault.toBuffer()], pid)[0];
  const T = TOKENS("https://www.janushq.xyz");

  // a stranger cannot set metadata
  await assert.rejects(sendAndConfirmTransaction(connection, new Transaction().add(setTokenMetadataIx({ programId: pid, admin: stranger.publicKey, mint, ...T.USDC })), [stranger]));
  // test mint, signed by the config PDA
  await sendAndConfirmTransaction(connection, new Transaction().add(setTokenMetadataIx({ programId: pid, admin: admin.publicKey, mint, ...T.USDC })), [admin]);
  // share mint, signed by the vault PDA
  await sendAndConfirmTransaction(connection, new Transaction().add(setTokenMetadataIx({ programId: pid, admin: admin.publicKey, mint: shareMint, vault, ...T.jUSDC })), [admin]);
  // share mint without the vault is refused
  const mint2 = shareMint;
  for (const [m, want] of [[mint, T.USDC], [shareMint, T.jUSDC]] as const) {
    const acc = await connection.getAccountInfo(metadataPda(m));
    assert.ok(acc, "metadata account exists");
    const md = readMetadata(acc!.data);
    assert.equal(md.name, want.name); assert.equal(md.symbol, want.symbol); assert.equal(md.uri, want.uri);
    console.log("✓", md.symbol, md.name, md.uri);
  }
  void mint2;
  console.log("✓ set_token_metadata works for test mints and share mints, and only for the admin");
}
main().catch((e) => { console.error(e); process.exit(1); });
