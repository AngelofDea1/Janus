"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAnchorWallet, useConnection, useWallet } from "@solana/wallet-adapter-react";
import type { BN } from "@coral-xyz/anchor";
import { Connection, PublicKey } from "@solana/web3.js";
import { JANUS_USDC_MINT, ata, configPda, fromBaseUnits, getJanusProgram, vaultPda } from "./janus-chain";

export interface WithdrawalView {
  address: PublicKey; id: number; shares: number; assets: number; unlockTime: number; completed: boolean;
}

export interface VaultState {
  loading: boolean; error: boolean;
  vaultAddress: PublicKey; shareMint: PublicKey | null; vaultTokens: PublicKey | null;
  totalAssets: number; apyPct: number; sharePrice: number; withdrawalDelay: number; paused: boolean;
  walletUsdc: number; walletShares: number; requests: WithdrawalView[];
  refresh: () => Promise<void>;
}

async function balanceOf(c: Connection, a: PublicKey): Promise<number> {
  try { const r = await c.getTokenAccountBalance(a, "confirmed"); return Number(r.value.amount) / 10 ** r.value.decimals; }
  catch { return 0; }
}

export function useVault(): VaultState {
  const { connection } = useConnection();
  const anchorWallet = useAnchorWallet();
  const { publicKey } = useWallet();
  const program = useMemo(() => getJanusProgram(connection, anchorWallet), [connection, anchorWallet]);
  const vaultAddress = useMemo(() => vaultPda(), []);
  const [s, setS] = useState<Omit<VaultState, "refresh" | "vaultAddress">>({
    loading: true, error: false, shareMint: null, vaultTokens: null, totalAssets: 0, apyPct: 0, sharePrice: 1,
    withdrawalDelay: 172800, paused: false, walletUsdc: 0, walletShares: 0, requests: [],
  });

  const refresh = useCallback(async () => {
    try {
      const [vault, config] = await Promise.all([program.account.vault.fetch(vaultAddress), program.account.config.fetch(configPda())]);
      const supply = await connection.getTokenSupply(vault.shareMint, "confirmed");
      const shares = Number(supply.value.amount) / 10 ** supply.value.decimals;
      const totalAssets = fromBaseUnits(vault.totalAssets);
      let walletUsdc = 0, walletShares = 0, requests: WithdrawalView[] = [];
      if (publicKey) {
        const [a, sh, reqs] = await Promise.all([
          balanceOf(connection, ata(JANUS_USDC_MINT, publicKey)),
          balanceOf(connection, ata(vault.shareMint, publicKey)),
          program.account.withdrawalRequest.all([
            { memcmp: { offset: 8, bytes: vaultAddress.toBase58() } },
            { memcmp: { offset: 8 + 32, bytes: publicKey.toBase58() } },
          ]),
        ]);
        walletUsdc = a; walletShares = sh;
        requests = reqs.map((r) => ({
          address: r.publicKey, id: (r.account.id as BN).toNumber(), shares: fromBaseUnits(r.account.shares),
          assets: fromBaseUnits(r.account.assets), unlockTime: (r.account.unlockTime as BN).toNumber(), completed: r.account.completed,
        })).sort((x, y) => y.id - x.id);
      }
      setS({
        loading: false, error: false, shareMint: vault.shareMint, vaultTokens: vault.vaultTokens, totalAssets,
        apyPct: vault.estimatedApyBps / 100, sharePrice: shares > 0 && totalAssets > 0 ? totalAssets / shares : 1,
        withdrawalDelay: (vault.withdrawalDelay as BN).toNumber(), paused: config.paused, walletUsdc, walletShares, requests,
      });
    } catch (e) {
      console.warn("[janus] could not load vault", e);
      setS((p) => ({ ...p, loading: false, error: true }));
    }
  }, [program, connection, vaultAddress, publicKey]);

  useEffect(() => { refresh(); const t = setInterval(refresh, 15000); return () => clearInterval(t); }, [refresh]);
  return { ...s, vaultAddress, refresh };
}
