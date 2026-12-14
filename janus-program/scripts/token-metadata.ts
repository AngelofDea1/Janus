/**
 * Wallet logos for the program's mints (test USDC/USDT and the jUSDC/jUSDT share tokens).
 * Calls the admin-only set_token_metadata instruction, which has the controlling PDA create the
 * Metaplex metadata account. Raw instruction, so it does not need a rebuilt IDL.
 */
import { createHash } from "node:crypto";
import { PublicKey, SystemProgram, SYSVAR_RENT_PUBKEY, TransactionInstruction } from "@solana/web3.js";

export const TOKEN_METADATA_PROGRAM_ID = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");

const str = (s: string) => { const b = Buffer.from(s, "utf8"); const l = Buffer.alloc(4); l.writeUInt32LE(b.length); return Buffer.concat([l, b]); };

export function metadataPda(mint: PublicKey) {
  return PublicKey.findProgramAddressSync([Buffer.from("metadata"), TOKEN_METADATA_PROGRAM_ID.toBuffer(), mint.toBuffer()], TOKEN_METADATA_PROGRAM_ID)[0];
}

export function setTokenMetadataIx(a: { programId: PublicKey; admin: PublicKey; mint: PublicKey; vault?: PublicKey; name: string; symbol: string; uri: string }) {
  const [config] = PublicKey.findProgramAddressSync([Buffer.from("config")], a.programId);
  const disc = createHash("sha256").update("global:set_token_metadata").digest().subarray(0, 8);
  const authority = a.vault ?? config;
  return new TransactionInstruction({
    programId: a.programId,
    keys: [
      { pubkey: a.admin, isSigner: true, isWritable: true },
      { pubkey: config, isSigner: false, isWritable: false },
      { pubkey: a.vault ?? a.programId, isSigner: false, isWritable: false }, // Option<Vault>: the program id means None
      { pubkey: a.mint, isSigner: false, isWritable: false },
      { pubkey: authority, isSigner: false, isWritable: false },
      { pubkey: metadataPda(a.mint), isSigner: false, isWritable: true },
      { pubkey: TOKEN_METADATA_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([disc, str(a.name), str(a.symbol), str(a.uri)]),
  });
}

/** name, symbol and uri from a Metaplex metadata account. */
export function readMetadata(data: Buffer) {
  let o = 1 + 32 + 32;
  const rd = () => { const n = data.readUInt32LE(o); o += 4; const s = data.subarray(o, o + n).toString("utf8").replace(/\0+$/, ""); o += n; return s; };
  return { name: rd(), symbol: rd(), uri: rd() };
}

export const TOKENS = (base: string) => ({
  USDC: { name: "Test USDC (Janus devnet)", symbol: "USDC", uri: `${base}/tokens/test-usdc.json` },
  USDT: { name: "Test USDT (Janus devnet)", symbol: "USDT", uri: `${base}/tokens/test-usdt.json` },
  jUSDC: { name: "Janus USDC Vault Share", symbol: "jUSDC", uri: `${base}/tokens/jusdc.json` },
  jUSDT: { name: "Janus USDT Vault Share", symbol: "jUSDT", uri: `${base}/tokens/jusdt.json` },
});
