"use client";

import { useEffect, useMemo, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { BorshCoder, EventParser } from "@coral-xyz/anchor";
import idl from "@/lib/idl/janus_vault.json";
import { JANUS_MINTS, JANUS_PROGRAM_ID, JanusAsset, fromBaseUnits, vaultPda } from "@/lib/janusProgram";

export interface JanusEvent {
  name: string;          // Deposited, YieldHarvested, WithdrawalRequested, ...
  signature: string;
  blockTime: number;     // unix seconds
  actor: string;         // user / keeper / admin
  asset: JanusAsset | null;
  amount: number;        // UI units, 0 when not applicable
  data: Record<string, any>;
}

const vaultToAsset = (): Record<string, JanusAsset> => {
  const m: Record<string, JanusAsset> = {};
  (Object.keys(JANUS_MINTS) as JanusAsset[]).forEach((a) => { m[vaultPda(a).toBase58()] = a; });
  return m;
};

/** Reads recent program transactions and decodes the Anchor events emitted in their logs. */
export function useJanusActivity(limit = 25, refreshMs = 20_000) {
  const { connection } = useConnection();
  const parser = useMemo(() => new EventParser(JANUS_PROGRAM_ID, new BorshCoder(idl as any)), []);
  const [events, setEvents] = useState<JanusEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const vaults = vaultToAsset();
    const load = async () => {
      try {
        const sigs = await connection.getSignaturesForAddress(JANUS_PROGRAM_ID, { limit }, "confirmed");
        const out: JanusEvent[] = [];
        // small batches to stay under public devnet RPC rate limits
        for (let i = 0; i < sigs.length; i += 5) {
          const chunk = sigs.slice(i, i + 5).filter((s) => !s.err);
          const txs = await Promise.all(
            chunk.map((s) => connection.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }))
          );
          txs.forEach((tx, j) => {
            const logs = tx?.meta?.logMessages;
            if (!logs) return;
            for (const ev of parser.parseLogs(logs)) {
              const d = ev.data as Record<string, any>;
              const vaultKey = d.vault?.toBase58?.();
              const mintKey = d.mint?.toBase58?.() || d.assetMint?.toBase58?.();
              const asset =
                (vaultKey && vaults[vaultKey]) ||
                (mintKey && (Object.keys(JANUS_MINTS) as JanusAsset[]).find((a) => JANUS_MINTS[a].toBase58() === mintKey)) ||
                null;
              const raw = d.assets ?? d.amount ?? d.value;
              out.push({
                name: ev.name,
                signature: chunk[j].signature,
                blockTime: tx?.blockTime ?? chunk[j].blockTime ?? 0,
                actor: (d.user || d.keeper || d.actor || d.admin)?.toBase58?.() ?? "",
                asset,
                amount: raw !== undefined && ev.name !== "AdminAction" ? fromBaseUnits(raw) : 0,
                data: d,
              });
            }
          });
        }
        if (alive) setEvents(out);
      } catch (e) {
        console.warn("[janus] could not load activity", e);
      } finally {
        if (alive) setLoading(false);
      }
    };
    load();
    const t = setInterval(load, refreshMs);
    return () => { alive = false; clearInterval(t); };
  }, [connection, parser, limit, refreshMs]);

  return { events, loading };
}

export const EVENT_LABELS: Record<string, string> = {
  ConfigInitialized: "Protocol config initialised",
  TestMintCreated: "Test stablecoin created",
  VaultInitialized: "Vault created",
  FaucetClaimed: "Faucet claim",
  Deposited: "Deposit",
  WithdrawalRequested: "Withdrawal requested",
  WithdrawalCompleted: "Withdrawal claimed",
  YieldHarvested: "Yield harvested",
  AdminAction: "Admin action",
};
