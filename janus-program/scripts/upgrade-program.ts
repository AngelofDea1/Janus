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
const conn = new Connection(rpc, { commitment: "confirmed", disableRetryOnRateLimit: false });
const auth = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(keyPath, "utf8"))));
const so = readFileSync(soPath);
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u64 = (n: number) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const send = async (ixs: TransactionInstruction[], signers: Keypair[]) => {
  // confirm by polling over HTTP, which the public RPC rate-limits far less than websocket subscriptions
  const bh = await conn.getLatestBlockhash(); const tx = new Transaction({ feePayer: signers[0].publicKey, recentBlockhash: bh.blockhash }).add(...ixs); tx.sign(...signers);
  const sig = await conn.sendRawTransaction(tx.serialize(), { maxRetries: 5 });
  for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 2000)); const st = (await conn.getSignatureStatuses([sig])).value[0];
    if (st?.err) throw new Error("transaction failed " + JSON.stringify(st.err)); if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) return sig; }
  throw new Error("not confirmed " + sig); };

async function main() {
  const [programData] = PublicKey.findProgramAddressSync([PROGRAM.toBuffer()], LOADER);
  const pd = await conn.getAccountInfo(programData);
  if (!pd) throw new Error("program data account not found");
  const onchainAuth = new PublicKey(pd.data.subarray(13, 45));
  if (!onchainAuth.equals(auth.publicKey)) throw new Error(`upgrade authority is ${onchainAuth.toBase58()}, not this key`);
  const have = pd.data.length - 45;
  console.log(`program ${PROGRAM.toBase58()}: ${have} bytes on chain, new build ${so.length} bytes`);

  // 0. CLOSE_BUFFER=<address> closes an old buffer first and returns its rent to the authority
  if (process.env.CLOSE_BUFFER) {
    const old = new PublicKey(process.env.CLOSE_BUFFER);
    if (await conn.getAccountInfo(old)) {
      await send([new TransactionInstruction({ programId: LOADER, data: u32(5), keys: [
        { pubkey: old, isSigner: false, isWritable: true }, { pubkey: auth.publicKey, isSigner: false, isWritable: true }, { pubkey: auth.publicKey, isSigner: true, isWritable: false }] })], [auth]);
      console.log("closed old buffer", old.toBase58());
    }
  }

  // 1. extend the program account if the new build is bigger
  if (so.length > have) {
    const extra = Math.max(so.length - have + 4096, 10240); // the loader refuses extensions under 10,240 bytes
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

  // 2. buffer (BUFFER=<address> resumes one that was already created)
  let buffer: { publicKey: PublicKey };
  if (process.env.BUFFER) { buffer = { publicKey: new PublicKey(process.env.BUFFER) }; console.log("resuming buffer", buffer.publicKey.toBase58()); }
  else {
    const kp = Keypair.generate(); buffer = kp;
    const space = 37 + so.length;
    await send([
      SystemProgram.createAccount({ fromPubkey: auth.publicKey, newAccountPubkey: kp.publicKey, lamports: await conn.getMinimumBalanceForRentExemption(space), space, programId: LOADER }),
      new TransactionInstruction({ programId: LOADER, data: u32(0), keys: [{ pubkey: kp.publicKey, isSigner: false, isWritable: true }, { pubkey: auth.publicKey, isSigner: false, isWritable: false }] }),
    ], [auth, kp]);
    console.log("buffer", kp.publicKey.toBase58());
  }

  // 3. write the binary in chunks, a batch at a time, retrying failures
  const CHUNK = 900;
  const offsets: number[] = []; for (let o = 0; o < so.length; o += CHUNK) offsets.push(o);
  const writeIx = (o: number) => { const bytes = so.subarray(o, o + CHUNK);
    return new TransactionInstruction({ programId: LOADER, data: Buffer.concat([u32(1), u32(o), u64(bytes.length), bytes]), keys: [{ pubkey: buffer.publicKey, isSigner: false, isWritable: true }, { pubkey: auth.publicKey, isSigner: true, isWritable: false }] }); };
  // send each chunk once, slowly and without waiting on websockets, then read the buffer back and resend what is missing
  const RATE = Number(process.env.RATE || 3); // transactions a second
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const missing = async () => { const cur = (await conn.getAccountInfo(buffer.publicKey))!.data.subarray(37);
    return offsets.filter((o) => !Buffer.from(cur.subarray(o, o + CHUNK)).equals(so.subarray(o, o + CHUNK))); };
  let todo = await missing();
  console.log(`${offsets.length - todo.length} chunks already in place, ${todo.length} to write`);
  for (let round = 0; todo.length && round < 10; round++) {
    let bh = await conn.getLatestBlockhash();
    for (let i = 0; i < todo.length; i++) {
      if (i % 60 === 0 && i) bh = await conn.getLatestBlockhash();
      const tx = new Transaction({ feePayer: auth.publicKey, recentBlockhash: bh.blockhash }).add(writeIx(todo[i])); tx.sign(auth);
      for (let tries = 0; tries < 5; tries++) { try { await conn.sendRawTransaction(tx.serialize(), { skipPreflight: true, maxRetries: 3 }); break; } catch { await sleep(1500); } }
      if (i % 50 === 0) console.log(`round ${round + 1}: sent ${i}/${todo.length}`);
      await sleep(1000 / RATE);
    }
    await sleep(20000);
    todo = await missing();
    console.log(`round ${round + 1} done, ${todo.length} chunks still missing`);
  }
  if (todo.length) throw new Error("some chunks failed; rerun with BUFFER=" + buffer.publicKey.toBase58());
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
