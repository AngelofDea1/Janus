/**
 * Client for the Janus vault program (Anchor, janus_vault). Works in the browser and on the server.
 * Share price = total_assets / share_supply (the program mints shares at this price on deposit).
 */
import { AnchorProvider, BN, BorshCoder, EventParser, Program, type Idl, type Wallet } from "./anchor";
import { getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { Connection, Keypair, PublicKey, Transaction, type TransactionInstruction } from "@solana/web3.js";
import idlJson from "./idl/janus_vault.json";
import type { JanusVault } from "./idl/janus_vault";
import { ASSETS, PROGRAM_ID, type AssetSymbol } from "./config";

export const IDL = idlJson as unknown as JanusVault;
const enc = (s: string) => Buffer.from(s);
const pda = (...seeds: (Buffer | Uint8Array)[]) => PublicKey.findProgramAddressSync(seeds, PROGRAM_ID)[0];

export const configPda = () => pda(enc("config"));
export const vaultPda = (mint: PublicKey) => pda(enc("vault"), mint.toBuffer());
export const shareMintPda = (vault: PublicKey) => pda(enc("shares"), vault.toBuffer());
export const vaultTokensPda = (vault: PublicKey) => pda(enc("vault_tokens"), vault.toBuffer());
export const insurancePda = (vault: PublicKey) => pda(enc("insurance"), vault.toBuffer());
export const claimPda = (mint: PublicKey, user: PublicKey) => pda(enc("claim"), mint.toBuffer(), user.toBuffer());
export const requestPda = (vault: PublicKey, id: BN) => pda(enc("withdrawal"), vault.toBuffer(), id.toArrayLike(Buffer, "le", 8));

/** A read-only wallet so the program can be used without a signer (server, logged-out visitors). */
const readOnlyWallet = (): Wallet => {
  const kp = Keypair.generate();
  return {
    publicKey: kp.publicKey,
    payer: kp,
    signTransaction: async () => { throw new Error("read-only"); },
    signAllTransactions: async () => { throw new Error("read-only"); },
  } as unknown as Wallet;
};

export function getProgram(connection: Connection, wallet?: Wallet) {
  const provider = new AnchorProvider(connection, wallet ?? readOnlyWallet(), { commitment: "confirmed" });
  return new Program<JanusVault>(IDL, provider);
}

const toUi = (v: BN | bigint | number, decimals: number) => Number(v.toString()) / 10 ** decimals;
export const toBase = (ui: number, decimals: number) => new BN(Math.floor(ui * 10 ** decimals + 1e-6).toString());

export interface ConfigState { admin: string; keeper: string; paused: boolean; insuranceFeeBps: number; vaultCount: number }
export interface VaultState {
  symbol: AssetSymbol; share: string; address: string; mint: string; shareMint: string; vaultTokens: string; insuranceTokens: string;
  decimals: number; tvl: number; pending: number; totalYield: number; insurance: number; cap: number; withdrawalDelay: number;
  harvestCount: number; lastHarvest: number; nextRequestId: string; shareSupply: number; sharePrice: number; insuranceBalance: number;
}

export async function fetchConfig(connection: Connection): Promise<ConfigState> {
  const c = await getProgram(connection).account.config.fetch(configPda());
  return { admin: c.admin.toBase58(), keeper: c.keeper.toBase58(), paused: c.paused, insuranceFeeBps: c.insuranceFeeBps, vaultCount: c.vaultCount };
}

export async function fetchVault(connection: Connection, symbol: AssetSymbol): Promise<VaultState | null> {
  const a = ASSETS[symbol];
  const address = vaultPda(a.mint);
  const program = getProgram(connection);
  const v = await program.account.vault.fetchNullable(address);
  if (!v) return null;
  const d = v.decimals;
  const [supply, ins] = await Promise.all([
    connection.getTokenSupply(v.shareMint).then((r) => Number(r.value.amount)),
    connection.getTokenAccountBalance(v.insuranceTokens).then((r) => Number(r.value.amount)).catch(() => 0),
  ]);
  const total = Number(v.totalAssets.toString());
  return {
    symbol, share: a.share, address: address.toBase58(), mint: v.assetMint.toBase58(), shareMint: v.shareMint.toBase58(),
    vaultTokens: v.vaultTokens.toBase58(), insuranceTokens: v.insuranceTokens.toBase58(), decimals: d,
    tvl: toUi(v.totalAssets, d), pending: toUi(v.pendingWithdrawals, d), totalYield: toUi(v.totalYield, d),
    insurance: toUi(v.totalInsurance, d), cap: toUi(v.vaultCap, d), withdrawalDelay: Number(v.withdrawalDelay.toString()),
    harvestCount: Number(v.harvestCount.toString()), lastHarvest: Number(v.lastHarvest.toString()) * 1000,
    nextRequestId: v.nextRequestId.toString(), shareSupply: supply / 10 ** d,
    sharePrice: supply > 0 && total > 0 ? total / supply : 1, insuranceBalance: ins / 10 ** d,
  };
}

export interface RequestState { address: string; vault: string; id: string; shares: number; assets: number; requestTime: number; unlockTime: number; completed: boolean }

export async function fetchUserRequests(connection: Connection, user: PublicKey, vault: PublicKey, decimals: number): Promise<RequestState[]> {
  // WithdrawalRequest layout: 8 discriminator, vault (32), user (32)
  const rows = await getProgram(connection).account.withdrawalRequest.all([
    { memcmp: { offset: 8, bytes: vault.toBase58() } },
    { memcmp: { offset: 40, bytes: user.toBase58() } },
  ]);
  return rows
    .map(({ publicKey, account: r }) => ({
      address: publicKey.toBase58(), vault: r.vault.toBase58(), id: r.id.toString(),
      shares: toUi(r.shares, decimals), assets: toUi(r.assets, decimals),
      requestTime: Number(r.requestTime.toString()) * 1000, unlockTime: Number(r.unlockTime.toString()) * 1000, completed: r.completed,
    }))
    .sort((a, b) => b.requestTime - a.requestTime);
}

export async function tokenBalance(connection: Connection, owner: PublicKey, mint: PublicKey): Promise<number> {
  const ata = getAssociatedTokenAddressSync(mint, owner);
  try { return (await connection.getTokenAccountBalance(ata)).value.uiAmount ?? 0; } catch { return 0; }
}

export async function faucetReadyAt(connection: Connection, user: PublicKey, mint: PublicKey): Promise<number> {
  const c = await getProgram(connection).account.faucetClaim.fetchNullable(claimPda(mint, user));
  if (!c || c.lastClaim.isZero()) return 0;
  return (Number(c.lastClaim.toString()) + 6 * 3600) * 1000;
}

// ─── transactions ───────────────────────────────────────────────────────

const ix = {
  async faucet(connection: Connection, user: PublicKey, symbol: AssetSymbol) {
    const mint = ASSETS[symbol].mint;
    return getProgram(connection).methods.faucet().accountsPartial({
      user, config: configPda(), mint, userToken: getAssociatedTokenAddressSync(mint, user), claim: claimPda(mint, user),
    }).instruction();
  },
  async deposit(connection: Connection, user: PublicKey, symbol: AssetSymbol, amount: BN) {
    const mint = ASSETS[symbol].mint, vault = vaultPda(mint), shareMint = shareMintPda(vault);
    const userAsset = getAssociatedTokenAddressSync(mint, user);
    const pre = createAssociatedTokenAccountIdempotentInstruction(user, userAsset, user, mint);
    const main = await getProgram(connection).methods.deposit(amount).accountsPartial({
      user, config: configPda(), vault, assetMint: mint, shareMint, vaultTokens: vaultTokensPda(vault), userAsset,
      userShares: getAssociatedTokenAddressSync(shareMint, user),
    }).instruction();
    return [pre, main];
  },
  async requestWithdrawal(connection: Connection, user: PublicKey, symbol: AssetSymbol, shares: BN) {
    const mint = ASSETS[symbol].mint, vault = vaultPda(mint), shareMint = shareMintPda(vault);
    const program = getProgram(connection);
    const v = await program.account.vault.fetch(vault);
    return program.methods.requestWithdrawal(shares).accountsPartial({
      user, vault, shareMint, userShares: getAssociatedTokenAddressSync(shareMint, user), request: requestPda(vault, v.nextRequestId),
    }).instruction();
  },
  async completeWithdrawal(connection: Connection, user: PublicKey, symbol: AssetSymbol, request: PublicKey) {
    const mint = ASSETS[symbol].mint, vault = vaultPda(mint);
    return getProgram(connection).methods.completeWithdrawal().accountsPartial({
      user, vault, vaultTokens: vaultTokensPda(vault), request, assetMint: mint, userAsset: getAssociatedTokenAddressSync(mint, user),
    }).instruction();
  },
};
export const instructions = ix;

export async function buildTx(connection: Connection, payer: PublicKey, ixs: TransactionInstruction | TransactionInstruction[]) {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: payer, blockhash, lastValidBlockHeight });
  tx.add(...(Array.isArray(ixs) ? ixs : [ixs]));
  return { tx, blockhash, lastValidBlockHeight };
}

// ─── errors ─────────────────────────────────────────────────────────────

const PROGRAM_ERRORS = new Map<number, string>(IDL.errors.map((e) => [e.code as number, e.msg]));

/** Turn a wallet / RPC / Anchor error into one sentence a user can act on. */
export function explainError(e: unknown): string {
  const raw = e instanceof Error ? `${e.message} ${(e as { logs?: string[] }).logs?.join(" ") ?? ""}` : String(e);
  const custom = raw.match(/custom program error: 0x([0-9a-f]+)/i) || raw.match(/Error Number: (\d+)/);
  if (custom) {
    const code = custom[0].includes("0x") ? parseInt(custom[1], 16) : Number(custom[1]);
    const msg = PROGRAM_ERRORS.get(code);
    if (msg) return msg;
    if (code === 1) return "Not enough balance for this transaction";
  }
  if (/User rejected|rejected the request|declined/i.test(raw)) return "You cancelled the request in your wallet";
  if (/insufficient lamports|Attempt to debit an account but found no record of a prior credit/i.test(raw))
    return "You need a little devnet SOL for fees. Get some from faucet.solana.com";
  if (/blockhash not found|block height exceeded|expired/i.test(raw)) return "The network was slow and the transaction expired. Try again";
  if (/429|Too many requests/i.test(raw)) return "The RPC is rate limiting. Wait a few seconds and try again";
  return "The transaction failed. Check your wallet and try again";
}

// ─── events ─────────────────────────────────────────────────────────────

export type VaultEvent =
  | { kind: "Deposited"; sig: string; ts: number; vault: string; user: string; assets: number; shares: number; totalAssets: number }
  | { kind: "WithdrawalRequested"; sig: string; ts: number; vault: string; user: string; assets: number; shares: number; unlock: number }
  | { kind: "WithdrawalCompleted"; sig: string; ts: number; vault: string; user: string; assets: number }
  | { kind: "YieldHarvested"; sig: string; ts: number; vault: string; keeper: string; amount: number; fee: number; totalAssets: number; spreadBps: number; route: string }
  | { kind: "FaucetClaimed"; sig: string; ts: number; user: string; mint: string; amount: number }
  | { kind: "AdminAction"; sig: string; ts: number; action: string; actor: string; value: string };

const coder = new BorshCoder(IDL as unknown as Idl);
const parser = new EventParser(PROGRAM_ID, coder);
const n6 = (v: BN) => Number(v.toString()) / 1e6; // both vault assets use 6 decimals

/** Decode the Anchor events a transaction's logs contain. */
export function parseEvents(logs: string[], sig: string, blockTime: number | null): VaultEvent[] {
  const out: VaultEvent[] = [];
  try {
    for (const ev of parser.parseLogs(logs)) {
      const d = ev.data as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
      const ts = d.timestamp ? Number(d.timestamp.toString()) * 1000 : (blockTime ?? 0) * 1000;
      switch (ev.name) {
        case "Deposited": out.push({ kind: "Deposited", sig, ts, vault: d.vault.toBase58(), user: d.user.toBase58(), assets: n6(d.assets), shares: n6(d.shares), totalAssets: n6(d.totalAssets ?? d.total_assets) }); break;
        case "WithdrawalRequested": out.push({ kind: "WithdrawalRequested", sig, ts, vault: d.vault.toBase58(), user: d.user.toBase58(), assets: n6(d.assets), shares: n6(d.shares), unlock: Number((d.unlockTime ?? d.unlock_time).toString()) * 1000 }); break;
        case "WithdrawalCompleted": out.push({ kind: "WithdrawalCompleted", sig, ts, vault: d.vault.toBase58(), user: d.user.toBase58(), assets: n6(d.assets) }); break;
        case "YieldHarvested": out.push({ kind: "YieldHarvested", sig, ts, vault: d.vault.toBase58(), keeper: d.keeper.toBase58(), amount: n6(d.amount), fee: n6(d.insuranceFee ?? d.insurance_fee), totalAssets: n6(d.totalAssets ?? d.total_assets), spreadBps: Number(d.spreadBps ?? d.spread_bps), route: d.route }); break;
        case "FaucetClaimed": out.push({ kind: "FaucetClaimed", sig, ts, user: d.user.toBase58(), mint: d.mint.toBase58(), amount: n6(d.amount) }); break;
        case "AdminAction": out.push({ kind: "AdminAction", sig, ts, action: d.action, actor: d.actor.toBase58(), value: d.value.toString() }); break;
      }
    }
  } catch { /* logs from other programs or truncated logs */ }
  return out;
}
