"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAnchorWallet, useConnection, useWallet } from "@solana/wallet-adapter-react";
import { BN } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import {
  JanusAsset, JANUS_MINTS, ata, fromBaseUnits, getJanusProgram, vaultPda,
} from "@/lib/janusProgram";

export interface WithdrawalRequestView {
  address: PublicKey;
  id: number;
  shares: number;
  assets: number;
  unlockTime: number; // unix seconds
  completed: boolean;
}

export interface JanusVaultState {
  loading: boolean;
  vaultAddress: PublicKey;
  shareMint: PublicKey | null;
  vaultTokens: PublicKey | null;
  totalAssets: number;
  pendingWithdrawals: number;
  totalYield: number;
  totalInsurance: number;
  vaultCap: number;
  withdrawalDelay: number;
  apyPct: number;
  harvestCount: number;
  lastHarvest: number;
  shareSupply: number;
  sharePrice: number; // assets per 1 share
  paused: boolean;
  walletAsset: number;
  walletShares: number;
  hasAssetAccount: boolean;
  requests: WithdrawalRequestView[];
  refresh: () => Promise<void>;
}

async function tokenBalance(connection: any, address: PublicKey): Promise<number | null> {
  try {
    const r = await connection.getTokenAccountBalance(address, "confirmed");
    return Number(r.value.amount) / 10 ** r.value.decimals;
  } catch {
    return null; // account does not exist yet
  }
}

export function useJanusVault(asset: JanusAsset): JanusVaultState {
  const { connection } = useConnection();
  const anchorWallet = useAnchorWallet();
  const { publicKey } = useWallet();
  const program = useMemo(() => getJanusProgram(connection, anchorWallet), [connection, anchorWallet]);
  const vaultAddress = useMemo(() => vaultPda(asset), [asset]);

  const [state, setState] = useState<Omit<JanusVaultState, "refresh" | "vaultAddress">>({
    loading: true, shareMint: null, vaultTokens: null, totalAssets: 0, pendingWithdrawals: 0,
    totalYield: 0, totalInsurance: 0, vaultCap: 0, withdrawalDelay: 0, apyPct: 0, harvestCount: 0,
    lastHarvest: 0, shareSupply: 0, sharePrice: 1, paused: false, walletAsset: 0, walletShares: 0,
    hasAssetAccount: false, requests: [],
  });

  const refresh = useCallback(async () => {
    try {
      const [vault, config] = await Promise.all([
        program.account.vault.fetch(vaultAddress),
        program.account.config.fetch(PublicKey.findProgramAddressSync([Buffer.from("config")], program.programId)[0]),
      ]);
      const supplyInfo = await connection.getTokenSupply(vault.shareMint, "confirmed");
      const shareSupply = Number(supplyInfo.value.amount) / 10 ** supplyInfo.value.decimals;
      const totalAssets = fromBaseUnits(vault.totalAssets);
      const sharePrice = shareSupply > 0 && totalAssets > 0 ? totalAssets / shareSupply : 1;

      let walletAsset = 0, walletShares = 0, hasAssetAccount = false;
      let requests: WithdrawalRequestView[] = [];
      if (publicKey) {
        const [a, s, reqs] = await Promise.all([
          tokenBalance(connection, ata(JANUS_MINTS[asset], publicKey)),
          tokenBalance(connection, ata(vault.shareMint, publicKey)),
          program.account.withdrawalRequest.all([
            { memcmp: { offset: 8, bytes: vaultAddress.toBase58() } },
            { memcmp: { offset: 8 + 32, bytes: publicKey.toBase58() } },
          ]),
        ]);
        hasAssetAccount = a !== null;
        walletAsset = a ?? 0;
        walletShares = s ?? 0;
        requests = reqs
          .map((r) => ({
            address: r.publicKey,
            id: (r.account.id as BN).toNumber(),
            shares: fromBaseUnits(r.account.shares),
            assets: fromBaseUnits(r.account.assets),
            unlockTime: (r.account.unlockTime as BN).toNumber(),
            completed: r.account.completed,
          }))
          .sort((x, y) => y.id - x.id);
      }

      setState({
        loading: false,
        shareMint: vault.shareMint,
        vaultTokens: vault.vaultTokens,
        totalAssets,
        pendingWithdrawals: fromBaseUnits(vault.pendingWithdrawals),
        totalYield: fromBaseUnits(vault.totalYield),
        totalInsurance: fromBaseUnits(vault.totalInsurance),
        vaultCap: fromBaseUnits(vault.vaultCap),
        withdrawalDelay: (vault.withdrawalDelay as BN).toNumber(),
        apyPct: vault.estimatedApyBps / 100,
        harvestCount: (vault.harvestCount as BN).toNumber(),
        lastHarvest: (vault.lastHarvest as BN).toNumber(),
        shareSupply,
        sharePrice,
        paused: config.paused,
        walletAsset,
        walletShares,
        hasAssetAccount,
        requests,
      });
    } catch (e) {
      console.warn("[janus] could not load vault", asset, e);
      setState((s) => ({ ...s, loading: false }));
    }
  }, [program, connection, vaultAddress, publicKey, asset]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 15_000);
    return () => clearInterval(t);
  }, [refresh]);

  return { ...state, vaultAddress, refresh };
}
