/**
 * End-to-end test against a local validator:
 *   solana-test-validator --reset --bpf-program <PROGRAM_ID> target/deploy/janus_vault.so
 *   RPC_URL=http://127.0.0.1:8899 npm test
 */
import anchor from "@coral-xyz/anchor";
const { Program, BN } = anchor;
type Program<T extends anchor.Idl> = anchor.Program<T>;
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram } from "@solana/web3.js";
import { getAssociatedTokenAddressSync, getAccount, createAssociatedTokenAccountIdempotent } from "@solana/spl-token";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { JanusVault } from "../target/types/janus_vault";

const idl = JSON.parse(readFileSync(new URL("../target/idl/janus_vault.json", import.meta.url), "utf8"));
const RPC = process.env.RPC_URL || "http://127.0.0.1:8899";
const connection = new Connection(RPC, "confirmed");

const enc = (s: string) => Buffer.from(s);
const u64le = (n: number | BN) => new BN(n).toArrayLike(Buffer, "le", 8);

async function fund(kp: Keypair, sol = 10) {
  const sig = await connection.requestAirdrop(kp.publicKey, sol * LAMPORTS_PER_SOL);
  await connection.confirmTransaction(sig, "confirmed");
}

function programFor(kp: Keypair): Program<JanusVault> {
  const provider = new anchor.AnchorProvider(connection, new anchor.Wallet(kp), { commitment: "confirmed" });
  return new Program<JanusVault>(idl, provider);
}

async function expectError(p: Promise<unknown>, code: string) {
  try {
    await p;
  } catch (e: any) {
    const msg = String(e?.error?.errorCode?.code ?? e?.message ?? e) + JSON.stringify(e?.logs ?? []);
    assert.ok(msg.includes(code), `expected ${code}, got ${msg.slice(0, 300)}`);
    return;
  }
  throw new Error(`expected error ${code}`);
}

async function main() {
  const admin = Keypair.generate();
  const keeper = Keypair.generate();
  const alice = Keypair.generate();
  const bob = Keypair.generate();
  await Promise.all([admin, keeper, alice, bob].map((k) => fund(k)));

  const pa = programFor(admin);
  const pid = pa.programId;
  const [config] = PublicKey.findProgramAddressSync([enc("config")], pid);

  // 1. config
  await pa.methods.initializeConfig(keeper.publicKey, 500).accounts({ admin: admin.publicKey }).rpc();
  const cfg = await pa.account.config.fetch(config);
  assert.equal(cfg.insuranceFeeBps, 500);
  console.log("✓ config initialised");

  // 2. test mints
  const mints: Record<string, PublicKey> = {};
  for (const sym of ["USDC", "USDT"]) {
    await pa.methods.createTestMint(sym, 6).accounts({ admin: admin.publicKey }).rpc();
    mints[sym] = PublicKey.findProgramAddressSync([enc("test_mint"), enc(sym)], pid)[0];
  }
  console.log("✓ test mints", mints.USDC.toBase58(), mints.USDT.toBase58());

  // 3. vaults (cap 1M, delay 3s for test)
  const vaults: Record<string, PublicKey> = {};
  for (const sym of ["USDC", "USDT"]) {
    await pa.methods
      .initializeVault(new BN(1_000_000).mul(new BN(1e6)), new BN(3), 2500)
      .accounts({ admin: admin.publicKey, assetMint: mints[sym] })
      .rpc();
    vaults[sym] = PublicKey.findProgramAddressSync([enc("vault"), mints[sym].toBuffer()], pid)[0];
  }
  console.log("✓ vaults created");

  // 4. faucet + cooldown
  const palice = programFor(alice);
  await palice.methods.faucet().accounts({ user: alice.publicKey, mint: mints.USDC }).rpc();
  const aliceUsdc = getAssociatedTokenAddressSync(mints.USDC, alice.publicKey);
  assert.equal((await getAccount(connection, aliceUsdc)).amount, 10_000_000_000n);
  await expectError(palice.methods.faucet().accounts({ user: alice.publicKey, mint: mints.USDC }).rpc(), "FaucetCooldown");
  console.log("✓ faucet + cooldown");

  // 5. deposit
  const vUsdc = await pa.account.vault.fetch(vaults.USDC);
  await palice.methods
    .deposit(new BN(1000e6))
    .accounts({ user: alice.publicKey, assetMint: mints.USDC, shareMint: vUsdc.shareMint, vaultTokens: vUsdc.vaultTokens, userAsset: aliceUsdc })
    .rpc();
  const aliceShares = getAssociatedTokenAddressSync(vUsdc.shareMint, alice.publicKey);
  assert.equal((await getAccount(connection, aliceShares)).amount, 1_000_000_000n);
  console.log("✓ deposit 1000 → 1000 jUSDC");

  // 6. keeper harvest: fund keeper via admin_mint. The on-chain cap allows at most 50% APR on 1000 USDC
  //    over the 7-day window (about 9.59 USDC), so 100 is rejected and 5 goes through: 4.75 to vault, 0.25 to insurance
  const keeperUsdc = await createAssociatedTokenAccountIdempotent(connection, keeper, mints.USDC, keeper.publicKey);
  await pa.methods.adminMint(new BN(500e6)).accounts({ admin: admin.publicKey, mint: mints.USDC, destination: keeperUsdc }).rpc();
  const pk = programFor(keeper);
  const harvestAccounts = { keeper: keeper.publicKey, vault: vaults.USDC, vaultTokens: vUsdc.vaultTokens, insuranceTokens: vUsdc.insuranceTokens, keeperAsset: keeperUsdc };
  await expectError(pk.methods.harvestYield(new BN(100e6), 42, "too big").accounts(harvestAccounts).rpc(), "HarvestTooLarge");
  console.log("✓ harvest above the on-chain cap rejected");
  await pk.methods
    .harvestYield(new BN(5e6), 42, "SOL short Pacifica / long Orca spot")
    .accounts({ keeper: keeper.publicKey, vault: vaults.USDC, vaultTokens: vUsdc.vaultTokens, insuranceTokens: vUsdc.insuranceTokens, keeperAsset: keeperUsdc })
    .rpc();
  let v = await pa.account.vault.fetch(vaults.USDC);
  assert.equal(v.totalAssets.toString(), String(1004.75e6));
  assert.equal(v.totalInsurance.toString(), String(0.25e6));
  assert.equal((await getAccount(connection, vUsdc.insuranceTokens)).amount, 250_000n);
  console.log("✓ harvest: vault 1004.75, insurance 0.25");
  // straight after a harvest almost no time has passed, so even 1 USDC is over the cap
  await expectError(pk.methods.harvestYield(new BN(1e6), 42, "again").accounts(harvestAccounts).rpc(), "HarvestTooLarge");
  console.log("✓ back-to-back harvest capped");

  // non-keeper cannot harvest
  await expectError(
    palice.methods
      .harvestYield(new BN(1), 0, "x")
      .accounts({ keeper: alice.publicKey, vault: vaults.USDC, vaultTokens: vUsdc.vaultTokens, insuranceTokens: vUsdc.insuranceTokens, keeperAsset: aliceUsdc })
      .rpc(),
    "NotKeeper"
  );
  console.log("✓ non-keeper harvest rejected");

  // 7. bob deposits at higher share price
  const pbob = programFor(bob);
  await pbob.methods.faucet().accounts({ user: bob.publicKey, mint: mints.USDC }).rpc();
  const bobUsdc = getAssociatedTokenAddressSync(mints.USDC, bob.publicKey);
  await pbob.methods
    .deposit(new BN(1004.75e6))
    .accounts({ user: bob.publicKey, assetMint: mints.USDC, shareMint: vUsdc.shareMint, vaultTokens: vUsdc.vaultTokens, userAsset: bobUsdc })
    .rpc();
  const bobShares = getAssociatedTokenAddressSync(vUsdc.shareMint, bob.publicKey);
  assert.equal((await getAccount(connection, bobShares)).amount, 1_000_000_000n);
  console.log("✓ bob 1004.75 USDC → 1000 jUSDC (share price 1.00475)");

  // 8. alice requests withdrawal of all shares → 1004.75 USDC
  v = await pa.account.vault.fetch(vaults.USDC);
  const reqId = v.nextRequestId;
  const [reqPda] = PublicKey.findProgramAddressSync([enc("withdrawal"), vaults.USDC.toBuffer(), u64le(reqId)], pid);
  await palice.methods
    .requestWithdrawal(new BN(1000e6))
    .accounts({ user: alice.publicKey, vault: vaults.USDC, shareMint: vUsdc.shareMint, userShares: aliceShares })
    .rpc();
  const req = await pa.account.withdrawalRequest.fetch(reqPda);
  assert.equal(req.assets.toString(), String(1004.75e6));
  console.log("✓ withdrawal requested, 1004.75 queued");

  const completeIx = () =>
    palice.methods
      .completeWithdrawal()
      .accounts({ user: alice.publicKey, vault: vaults.USDC, vaultTokens: vUsdc.vaultTokens, request: reqPda, assetMint: mints.USDC })
      .rpc();
  await expectError(completeIx(), "DelayNotMet");
  console.log("✓ early completion rejected");

  // bob cannot complete alice's request
  await expectError(
    pbob.methods.completeWithdrawal().accounts({ user: bob.publicKey, vault: vaults.USDC, vaultTokens: vUsdc.vaultTokens, request: reqPda, assetMint: mints.USDC }).rpc(),
    "NotYourRequest"
  );
  console.log("✓ other user cannot claim");

  await new Promise((r) => setTimeout(r, 5000));
  const before = (await getAccount(connection, aliceUsdc)).amount;
  await completeIx();
  const after = (await getAccount(connection, aliceUsdc)).amount;
  assert.equal(after - before, 1_004_750_000n);
  await expectError(completeIx(), "AlreadyCompleted");
  console.log("✓ withdrawal completed: +1004.75 USDC, double-claim rejected");

  // 9. pause blocks deposits
  await pa.methods.setPaused(true).accounts({ admin: admin.publicKey }).rpc();
  await expectError(
    pbob.methods
      .deposit(new BN(1e6))
      .accounts({ user: bob.publicKey, assetMint: mints.USDC, shareMint: vUsdc.shareMint, vaultTokens: vUsdc.vaultTokens, userAsset: bobUsdc })
      .rpc(),
    "Paused"
  );
  await pa.methods.setPaused(false).accounts({ admin: admin.publicKey }).rpc();
  console.log("✓ pause/unpause");

  // non-admin cannot pause
  await expectError(palice.methods.setPaused(true).accounts({ admin: alice.publicKey }).rpc(), "NotAdmin");
  console.log("✓ non-admin rejected");

  // 10. cap
  await pa.methods.updateVault(new BN(2000e6), null, null).accounts({ admin: admin.publicKey, vault: vaults.USDC }).rpc();
  await expectError(
    pbob.methods
      .deposit(new BN(5000e6))
      .accounts({ user: bob.publicKey, assetMint: mints.USDC, shareMint: vUsdc.shareMint, vaultTokens: vUsdc.vaultTokens, userAsset: bobUsdc })
      .rpc(),
    "CapExceeded"
  );
  console.log("✓ vault cap enforced");

  // 11. USDT vault works independently
  await palice.methods.faucet().accounts({ user: alice.publicKey, mint: mints.USDT }).rpc();
  const vUsdt = await pa.account.vault.fetch(vaults.USDT);
  await palice.methods
    .deposit(new BN(250e6))
    .accounts({
      user: alice.publicKey,
      assetMint: mints.USDT,
      shareMint: vUsdt.shareMint,
      vaultTokens: vUsdt.vaultTokens,
      userAsset: getAssociatedTokenAddressSync(mints.USDT, alice.publicKey),
    })
    .rpc();
  assert.equal((await pa.account.vault.fetch(vaults.USDT)).totalAssets.toString(), String(250e6));
  console.log("✓ USDT vault deposit");

  console.log("\nALL TESTS PASSED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
