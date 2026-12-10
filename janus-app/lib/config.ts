import { clusterApiUrl, PublicKey } from "@solana/web3.js";
import idl from "./idl/janus_vault.json";

export type Cluster = "devnet" | "mainnet-beta";

export const CLUSTER: Cluster = (process.env.NEXT_PUBLIC_SOLANA_CLUSTER as Cluster) || "devnet";

/** Browser RPC. Use a Helius / Triton URL in production; the public endpoint rate-limits. */
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || clusterApiUrl(CLUSTER);

export const PROGRAM_ID = new PublicKey(process.env.NEXT_PUBLIC_JANUS_PROGRAM_ID || idl.address);

export type AssetSymbol = "USDC" | "USDT";

/** Circle's devnet USDC, claimable from faucet.circle.com. Mainnet USDC is EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v. */
export const CIRCLE_DEVNET_USDC = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
/** The program's own test mints from before Janus used Circle USDC; their vaults keep their history on the ledger. */
export const LEGACY_MINTS: { symbol: AssetSymbol; mint: PublicKey }[] = [{ symbol: "USDC", mint: new PublicKey("AzXayGrp97qvXVfHHNcx3BA5uu8NAfJhU9yxdJExxBDL") }];

/**
 * Vault assets. NEXT_PUBLIC_JANUS_USDC_MINT picks the USDC mint: Circle's devnet USDC (claim it at faucet.circle.com)
 * or the program's own test mint. Tether has no devnet USDT, so USDT stays on the program's test mint and faucet.
 */
export const ASSETS: Record<AssetSymbol, { symbol: AssetSymbol; share: string; mint: PublicKey; decimals: number }> = {
  USDC: {
    symbol: "USDC",
    share: "jUSDC",
    mint: new PublicKey(process.env.NEXT_PUBLIC_JANUS_USDC_MINT || "AzXayGrp97qvXVfHHNcx3BA5uu8NAfJhU9yxdJExxBDL"),
    decimals: 6,
  },
  USDT: {
    symbol: "USDT",
    share: "jUSDT",
    mint: new PublicKey(process.env.NEXT_PUBLIC_JANUS_USDT_MINT || "EQV6N8gktchoumiKqWoRBwLFM2Jgidz3MRj6TP7JcvVS"),
    decimals: 6,
  },
};
export const ASSET_LIST = Object.values(ASSETS);

/** The faucet instruction only exists on the devnet test mints. */
export const HAS_FAUCET = CLUSTER === "devnet";
/** Where test tokens for an asset come from: the program's faucet, Circle's public faucet, or nowhere (mainnet). */
export const faucetKind = (symbol: AssetSymbol): "program" | "circle" | null =>
  CLUSTER !== "devnet" ? null : ASSETS[symbol].mint.toBase58() === CIRCLE_DEVNET_USDC ? "circle" : "program";
export const CIRCLE_FAUCET = "https://faucet.circle.com";

const q = CLUSTER === "devnet" ? "?cluster=devnet" : "";
export const explorerTx = (sig: string) => `https://solscan.io/tx/${sig}${q}`;
export const explorerAddr = (a: string) => `https://solscan.io/account/${a}${q}`;
export const shortAddr = (a: string, n = 4) => `${a.slice(0, n)}…${a.slice(-n)}`;

export const SITE = {
  url: "https://janushq.xyz",
  x: "https://x.com/janusprotocol_",
  discord: "https://discord.gg/23skEWUbbk",
  github: "https://github.com/AngelofDea1/Janus",
};
