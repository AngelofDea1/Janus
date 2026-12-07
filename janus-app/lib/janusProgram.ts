import { AnchorProvider, BN, Program } from "@coral-xyz/anchor";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import idl from "@/lib/idl/janus_vault.json";
import type { JanusVault } from "@/lib/idl/janus_vault";

export type JanusAsset = "USDC" | "USDT";
export const JANUS_ASSETS: JanusAsset[] = ["USDC", "USDT"];

export const JANUS_PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_JANUS_PROGRAM_ID || (idl as { address: string }).address
);

// Test stablecoin mints created by janus-program/scripts/setup-devnet.ts
export const JANUS_MINTS: Record<JanusAsset, PublicKey> = {
  USDC: new PublicKey(process.env.NEXT_PUBLIC_JANUS_USDC_MINT || "AzXayGrp97qvXVfHHNcx3BA5uu8NAfJhU9yxdJExxBDL"),
  USDT: new PublicKey(process.env.NEXT_PUBLIC_JANUS_USDT_MINT || "EQV6N8gktchoumiKqWoRBwLFM2Jgidz3MRj6TP7JcvVS"),
};

export const DECIMALS = 6;
export const FAUCET_AMOUNT = 10_000;

const enc = (s: string) => Buffer.from(s);
const pda = (...seeds: Buffer[]) => PublicKey.findProgramAddressSync(seeds, JANUS_PROGRAM_ID)[0];

export const configPda = () => pda(enc("config"));
export const vaultPda = (asset: JanusAsset) => pda(enc("vault"), JANUS_MINTS[asset].toBuffer());
export const withdrawalPda = (vault: PublicKey, id: BN | number) =>
  pda(enc("withdrawal"), vault.toBuffer(), new BN(id).toArrayLike(Buffer, "le", 8));
export const claimPda = (asset: JanusAsset, user: PublicKey) =>
  pda(enc("claim"), JANUS_MINTS[asset].toBuffer(), user.toBuffer());

/** Read-only wallet so the app can load vault data before anyone connects. */
const readOnlyWallet = (): AnchorWallet => {
  const kp = Keypair.generate();
  return {
    publicKey: kp.publicKey,
    signTransaction: async () => { throw new Error("Connect a wallet first"); },
    signAllTransactions: async () => { throw new Error("Connect a wallet first"); },
  } as AnchorWallet;
};

export function getJanusProgram(connection: Connection, wallet?: AnchorWallet | null): Program<JanusVault> {
  const provider = new AnchorProvider(connection, wallet ?? readOnlyWallet(), { commitment: "confirmed" });
  return new Program<JanusVault>(idl as JanusVault, provider);
}

/** UI number -> base units (6 decimals), avoiding float drift. */
export function toBaseUnits(amount: string | number): BN {
  const [whole, frac = ""] = String(amount).trim().split(".");
  const fracPadded = (frac + "000000").slice(0, DECIMALS);
  return new BN(whole || "0").mul(new BN(10).pow(new BN(DECIMALS))).add(new BN(fracPadded || "0"));
}

export const fromBaseUnits = (v: BN | bigint | number | string): number =>
  Number(v.toString()) / 10 ** DECIMALS;

export const ata = (mint: PublicKey, owner: PublicKey) => getAssociatedTokenAddressSync(mint, owner);

/** Turn Anchor / wallet errors into one readable line for the UI. */
export function readableError(err: unknown): string {
  const e = err as any;
  const code = e?.error?.errorMessage || e?.error?.errorCode?.code;
  if (code) return code;
  const msg = String(e?.message || e || "Transaction failed");
  if (/User rejected/i.test(msg)) return "You rejected the transaction in your wallet";
  if (/insufficient lamports|0x1\b/i.test(msg)) return "Not enough devnet SOL for fees. Get some at faucet.solana.com";
  const custom = msg.match(/Error Message: ([^.]+)/);
  return custom ? custom[1] : msg.slice(0, 180);
}
