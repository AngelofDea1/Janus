import { AnchorProvider, BN, Program } from "@coral-xyz/anchor";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import idl from "@/lib/idl/janus_vault.json";
import type { JanusVault } from "@/lib/idl/janus_vault";

export const JANUS_PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_JANUS_PROGRAM_ID || (idl as { address: string }).address
);

/** Test USDC mint created by janus-program/scripts/setup-devnet.ts (the vault only accepts this mint on devnet). */
export const JANUS_USDC_MINT = new PublicKey(
  process.env.NEXT_PUBLIC_JANUS_USDC_MINT || "AzXayGrp97qvXVfHHNcx3BA5uu8NAfJhU9yxdJExxBDL"
);

export const DECIMALS = 6;

const enc = (s: string) => Buffer.from(s);
const pda = (...seeds: Buffer[]) => PublicKey.findProgramAddressSync(seeds, JANUS_PROGRAM_ID)[0];

export const configPda = () => pda(enc("config"));
export const vaultPda = () => pda(enc("vault"), JANUS_USDC_MINT.toBuffer());
export const withdrawalPda = (vault: PublicKey, id: BN | number) =>
  pda(enc("withdrawal"), vault.toBuffer(), new BN(id).toArrayLike(Buffer, "le", 8));
export const claimPda = (user: PublicKey) => pda(enc("claim"), JANUS_USDC_MINT.toBuffer(), user.toBuffer());
export const ata = (mint: PublicKey, owner: PublicKey) => getAssociatedTokenAddressSync(mint, owner);

/** Read-only wallet so vault data loads before anyone connects. */
const readOnlyWallet = (): AnchorWallet => {
  const kp = Keypair.generate();
  return {
    publicKey: kp.publicKey,
    signTransaction: async () => { throw new Error("Connect a wallet first"); },
    signAllTransactions: async () => { throw new Error("Connect a wallet first"); },
  } as unknown as AnchorWallet;
};

export function getJanusProgram(connection: Connection, wallet?: AnchorWallet | null): Program<JanusVault> {
  const provider = new AnchorProvider(connection, wallet ?? readOnlyWallet(), { commitment: "confirmed" });
  return new Program<JanusVault>(idl as JanusVault, provider);
}

/** UI number -> base units (6 decimals) without float drift. */
export function toBaseUnits(amount: string | number): BN {
  const [whole, frac = ""] = String(amount).trim().split(".");
  return new BN(whole || "0").mul(new BN(10).pow(new BN(DECIMALS))).add(new BN((frac + "000000").slice(0, DECIMALS) || "0"));
}
export const fromBaseUnits = (v: BN | bigint | number | string): number => Number(v.toString()) / 10 ** DECIMALS;

/** One readable line for the UI from Anchor / wallet errors. */
export function readableError(err: unknown): string {
  const e = err as { error?: { errorMessage?: string; errorCode?: { code?: string } }; message?: string } | undefined;
  const known = e?.error?.errorMessage || e?.error?.errorCode?.code;
  if (known) return known;
  const msg = String(e?.message || err || "Transaction failed");
  if (/User rejected/i.test(msg)) return "You rejected the transaction in your wallet";
  if (/insufficient lamports|0x1\b/i.test(msg)) return "Not enough devnet SOL for fees. Get some at faucet.solana.com";
  const custom = msg.match(/Error Message: ([^.]+)/);
  return custom ? custom[1] : msg.slice(0, 180);
}
