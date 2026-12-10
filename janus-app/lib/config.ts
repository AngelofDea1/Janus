import { clusterApiUrl, PublicKey } from "@solana/web3.js";
import idl from "./idl/janus_vault.json";

export type Cluster = "devnet" | "mainnet-beta";

export const CLUSTER: Cluster = (process.env.NEXT_PUBLIC_SOLANA_CLUSTER as Cluster) || "devnet";

/** Browser RPC. Use a Helius / Triton URL in production; the public endpoint rate-limits. */
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || clusterApiUrl(CLUSTER);

export const PROGRAM_ID = new PublicKey(process.env.NEXT_PUBLIC_JANUS_PROGRAM_ID || idl.address);

export type AssetSymbol = "USDC" | "USDT";

/**
 * Vault assets. On devnet these are the program's own test mints (claimable from the in-app faucet).
 * On mainnet set NEXT_PUBLIC_JANUS_USDC_MINT to Circle USDC (EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v).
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
