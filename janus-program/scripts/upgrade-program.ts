/**
 * Upgrade the deployed program from a new .so without the Solana CLI.
 *   npx tsx scripts/upgrade-program.ts <program.so> <authority-keypair.json> [rpc]
 * Writes the binary into a fresh buffer, extends the program account if it needs more room,
 * then upgrades. The buffer's rent goes back to the authority.
 */
import { Connection, Keypair, PublicKey, SystemProgram, SYSVAR_CLOCK_PUBKEY, SYSVAR_RENT_PUBKEY, Transaction, TransactionInstruction, sendAndConfirmTransaction, ComputeBudgetProgram } from "@solana/web3.js";
import { readFileSync } from "node:fs";

const LOADER = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const PROGRAM = new PublicKey(process.env.PROGRAM_ID || "CgTXDuvfZCacfQYeMrawpSpbUDJ8wmrJerUneEXLyMLq");
const [soPath, keyPath, rpc = "https://api.devnet.solana.com"] = process.argv.slice(2);
const conn = new Connection(rpc, "confirmed");
const auth = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(keyPath, "utf8"))));
const so = readFileSync(soPath);
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u64 = (n: number) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const send = (ixs: TransactionInstruction[], signers: Keypair[]) => sendAndConfirmTransaction(conn, new Transaction().add(...ixs), signers, { commitment: "confirmed" });

async function main() {
  const [programData] = PublicKey.findProgramAddressSync([PROGRAM.toBuffer()], LOADER);
  const pd = await conn.getAccountInfo(programData);
  if (!pd) throw new Error("program data account not found");
  const onchainAuth = new PublicKey(pd.data.subarray(13, 45));
  if (!onchainAuth.equals(auth.publicKey)) throw new Error(`upgrade authority is ${onchainAuth.toBase58()}, not this key`);
  const have = pd.data.length - 45;
  console.log(`program ${PROGRAM.toBase58()}: ${have} bytes on chain, new build ${so.length} bytes`);

  // 1. extend the program account if the new build is bigger
  if (so.length > have) {
    const extra = so.length - have + 4096;
    const plain = new TransactionInstruction({ programId: LOADER, data: Buffer.concat([u32(6), u32(extra)]), keys: [
      { pubkey: programData, isSigner: false, isWritable: true }, { pubkey: PROGRAM, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }, { pubkey: auth.publicKey, isSigner: true, isWritable: true }] });
    const checked = new TransactionInstruction({ programId: LOADER, data: Buffer.concat([u32(9), u32(extra)]), keys: [
      { pubkey: programData, isSigner: false, isWritable: true }, { pubkey: PROGRAM, isSigner: false, isWritable: true },
      { pubkey: auth.publicKey, isSigner: true, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }, { pubkey: auth.publicKey, isSigner: true, isWritable: true }] });
    try { await send([checked], [auth]); } catch { await send([plain], [auth]); }
    console.log(`extended by ${extra} bytes`);
  }

  // 2. buffer
  const buffer = Keypair.generate();
  const space = 37 + so.length;
  await send([
    SystemProgram.createAccount({ fromPubkey: auth.publicKey, newAccountPubkey: buffer.publicKey, lamports: await conn.getMinimumBalanceForRentExemption(space), space, programId: LOADER }),
    new TransactionInstruction({ programId: LOADER, data: u32(0), keys: [{ pubkey: buffer.publicKey, isSigner: false, isWritable: true }, { pubkey: auth.publicKey, isSigner: false, isWritable: false }] }),
  ], [auth, buffer]);
  console.log("buffer", buffer.publicKey.toBase58());

  // 3. write the binary in chunks, a batch at a time, retrying failures
  const CHUNK = 900;
  const offsets: number[] = []; for (let o = 0; o < so.length; o += CHUNK) offsets.push(o);
  const writeIx = (o: number) => { const bytes = so.subarray(o, o + CHUNK);
    return new TransactionInstruction({ programId: LOADER, data: Buffer.concat([u32(1), u32(o), u64(bytes.length), bytes]), keys: [{ pubkey: buffer.publicKey, isSigner: false, isWritable: true }, { pubkey: auth.publicKey, isSigner: true, isWritable: false }] }); };
  let todo = offsets;
  for (let round = 0; todo.length && round < 6; round++) {
    const failed: number[] = [];
    for (let i = 0; i < todo.length; i += 40) {
      const batch = todo.slice(i, i + 40);
      const res = await Promise.allSettled(batch.map((o) => send([writeIx(o)], [auth])));
      res.forEach((r, j) => { if (r.status === "rejected") failed.push(batch[j]); });
      process.stdout.write(`\rwrote ${Math.min(i + 40, todo.length)}/${todo.length} (round ${round + 1})`);
    }
    todo = failed; console.log(failed.length ? `\n${failed.length} to retry` : "\nall chunks written");
  }
  if (todo.length) throw new Error("some chunks failed; buffer left at " + buffer.publicKey.toBase58());
  const written = (await conn.getAccountInfo(buffer.publicKey))!.data.subarray(37);
  if (!Buffer.from(written).equals(so)) throw new Error("buffer does not match the .so");
  console.log("buffer verified");

  // 4. upgrade
  await send([ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), new TransactionInstruction({ programId: LOADER, data: u32(3), keys: [
    { pubkey: programData, isSigner: false, isWritable: true }, { pubkey: PROGRAM, isSigner: false, isWritable: true },
    { pubkey: buffer.publicKey, isSigner: false, isWritable: true }, { pubkey: auth.publicKey, isSigner: false, isWritable: true },
    { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false }, { pubkey: SYSVAR_CLOCK_PUBKEY, isSigner: false, isWritable: false },
    { pubkey: auth.publicKey, isSigner: true, isWritable: false }] })], [auth]);
  console.log("upgraded");
}
main().catch((e) => { console.error(e?.message ?? e); process.exit(1); });
