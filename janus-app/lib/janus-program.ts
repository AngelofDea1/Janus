/**
 * Read side of the Janus program on Solana (devnet).
 * Writes live in lib/janus-chain.ts and are called from the vault and portfolio pages.
 */
import { Connection, PublicKey } from "@solana/web3.js";
import { JANUS_USDC_MINT, ata, fromBaseUnits, getJanusProgram, vaultPda } from "./janus-chain";
import { RPC_URL } from "./solana";

export const isPreview = false;

export async function getUsdcBalance(conn: Connection, owner: PublicKey): Promise<number> {
  try {
    const r = await conn.getTokenAccountBalance(ata(JANUS_USDC_MINT, owner), "confirmed");
    return Number(r.value.uiAmount ?? 0);
  } catch {
    return 0;
  }
}

export interface VaultStats {
  tvl: number; apy: number; sharePrice: number; insuranceFund: number; executions: number; preview: boolean;
}

const OFFLINE: VaultStats = { tvl: 0, apy: 0, sharePrice: 1, insuranceFund: 0, executions: 0, preview: true };

export async function getVaultStats(): Promise<VaultStats> {
  try {
    const conn = new Connection(RPC_URL, "confirmed");
    const program = getJanusProgram(conn);
    const v = await program.account.vault.fetch(vaultPda());
    const supply = await conn.getTokenSupply(v.shareMint, "confirmed");
    const shares = Number(supply.value.amount) / 10 ** supply.value.decimals;
    const tvl = fromBaseUnits(v.totalAssets);
    return {
      tvl, apy: v.estimatedApyBps / 100, sharePrice: shares > 0 && tvl > 0 ? tvl / shares : 1,
      insuranceFund: fromBaseUnits(v.totalInsurance), executions: v.harvestCount.toNumber(), preview: false,
    };
  } catch {
    return OFFLINE;
  }
}
