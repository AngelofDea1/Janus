"use client";
import { useCallback, useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL, PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { toast } from "sonner";
import { ASSETS, explorerTx, type AssetSymbol } from "./config";
import { buildTx, explainError, faucetReadyAt, fetchUserRequests, parseEvents, shareMintPda, tokenBalance, vaultPda, type RequestState, type VaultEvent } from "./vault";
import type { ProtocolState } from "./server/chain";
import type { serialiseMarket } from "./server/market";

export type Market = ReturnType<typeof serialiseMarket>;

/** Poll a JSON endpoint. Keeps the last good value on errors; exposes the error so views can say so. */
export function useJson<T>(url: string | null, ms = 30_000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!url) { setLoading(false); return; }
    let live = true;
    const load = async () => {
      try {
        const r = await fetch(url, { cache: "no-store" });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
        if (live) { setData(j); setError(null); }
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : "Could not load data");
      } finally {
        if (live) setLoading(false);
      }
    };
    setLoading(true);
    load();
    const i = ms ? setInterval(load, ms) : undefined;
    return () => { live = false; if (i) clearInterval(i); };
  }, [url, ms, tick]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { data, error, loading, reload };
}

export const useProtocol = () => useJson<ProtocolState>("/api/vault", 20_000);
export const useMarket = (notional?: number, hold?: number) =>
  useJson<Market>(`/api/market${notional || hold ? `?${new URLSearchParams({ ...(notional ? { notional: String(notional) } : {}), ...(hold ? { hold: String(hold) } : {}) })}` : ""}`, 30_000);
export const useLedger = (q: { kind?: string; user?: string } = {}) => {
  const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]).toString();
  return useJson<{ events: LedgerRow[] }>(`/api/ledger${p ? `?${p}` : ""}`, 20_000);
};

/** A ledger event with the vault's symbol, the asset it concerns and that asset's CoinGecko logo. */
export type LedgerRow = VaultEvent & { symbol: string; asset: string; image: string | null };

export interface UserVault { sol: number; asset: number; shares: number; requests: RequestState[]; faucetAt: number }

/** The connected wallet's balances and withdrawal requests for one vault, read straight from devnet. */
export function useUserVault(symbol: AssetSymbol) {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [data, setData] = useState<UserVault | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!publicKey) { setData(null); return; }
    const a = ASSETS[symbol];
    const vault = vaultPda(a.mint);
    try {
      const [sol, asset, shares, requests, faucetAt] = await Promise.all([
        connection.getBalance(publicKey),
        tokenBalance(connection, publicKey, a.mint),
        tokenBalance(connection, publicKey, shareMintPda(vault)),
        fetchUserRequests(connection, publicKey, vault, a.decimals),
        faucetReadyAt(connection, publicKey, a.mint).catch(() => 0),
      ]);
      setData({ sol: sol / LAMPORTS_PER_SOL, asset, shares, requests, faucetAt });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read your balances");
    }
  }, [connection, publicKey, symbol]);
  useEffect(() => {
    setData(null);
    load();
    const i = setInterval(load, 20_000);
    return () => clearInterval(i);
  }, [load]);
  return { data, error, reload: load };
}

/** Sign, send and confirm a transaction with toasts that link to Solscan and explain failures. */
export function useSend() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [busy, setBusy] = useState<string | null>(null);
  const send = useCallback(async (label: string, build: () => Promise<TransactionInstruction | TransactionInstruction[]>, success: string) => {
    if (!publicKey) return null;
    setBusy(label);
    const id = toast.loading(`${label}: approve in your wallet`);
    try {
      const ixs = await build();
      const { tx, blockhash, lastValidBlockHeight } = await buildTx(connection, publicKey, ixs);
      const sig = await sendTransaction(tx, connection, { preflightCommitment: "confirmed" });
      toast.loading(`${label}: confirming on Solana`, { id });
      const res = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      if (res.value.err) throw new Error(JSON.stringify(res.value.err));
      toast.success(success, { id, description: "Confirmed on Solana devnet", action: { label: "View", onClick: () => window.open(explorerTx(sig), "_blank") } });
      return sig;
    } catch (e) {
      toast.error(explainError(e), { id });
      return null;
    } finally {
      setBusy(null);
    }
  }, [connection, publicKey, sendTransaction]);
  return { send, busy };
}

export const shareAta = (owner: PublicKey, symbol: AssetSymbol) => getAssociatedTokenAddressSync(shareMintPda(vaultPda(ASSETS[symbol].mint)), owner);

/** Re-render every `ms` so countdowns move. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(i); }, [ms]);
  return now;
}

/** CoinGecko logos for coin ids, e.g. useLogos(["usd-coin", "tether"]). */
export function useLogos(ids: string[]) {
  return useJson<Record<string, { symbol: string; name: string; image: string }>>(ids.length ? `/api/logos?ids=${ids.join(",")}` : null, 0).data ?? {};
}

/** CoinGecko logos keyed by upper-case symbol, e.g. useSymbolLogos(["SOL", "USDC"]).SOL.image */
export function useSymbolLogos(symbols: string[]) {
  const key = [...new Set(symbols.map((s) => s.toUpperCase()).filter((s) => /^[A-Z0-9]{1,15}$/.test(s)))].sort().join(",");
  return useJson<Record<string, { symbol: string; name: string; image: string }>>(key ? `/api/logos?symbols=${key}` : null, 0).data ?? {};
}

/** The traded asset named at the start of a harvest route, e.g. "SOL short Pacifica / long Orca spot" -> "SOL". */
export const routeAsset = (route: string) => (route.match(/^([A-Za-z0-9]+)/)?.[1] ?? "").toUpperCase();

/**
 * This wallet's own vault history, read from the signatures of its share token account,
 * so the cost basis is right however old the deposit is.
 */
export function useUserHistory(symbol: AssetSymbol) {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [events, setEvents] = useState<VaultEvent[] | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!publicKey) { setEvents(null); return; }
    let live = true;
    (async () => {
      try {
        const ata = shareAta(publicKey, symbol);
        const sigs = (await connection.getSignaturesForAddress(ata, { limit: 100 })).filter((s) => !s.err);
        const out: VaultEvent[] = [];
        for (let i = 0; i < sigs.length; i += 10) {
          const chunk = sigs.slice(i, i + 10);
          const txs = await Promise.all(chunk.map((s) => connection.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }).catch(() => null)));
          txs.forEach((tx, k) => { if (tx?.meta?.logMessages) out.push(...parseEvents(tx.meta.logMessages, chunk[k].signature, tx.blockTime ?? null)); });
        }
        // claims touch the asset account, not the share account; requests carry the amount owed
        if (live) setEvents(out.filter((e) => "user" in e && e.user === publicKey.toBase58()).sort((a, b) => b.ts - a.ts));
      } catch {
        if (live) setEvents([]);
      }
    })();
    return () => { live = false; };
  }, [connection, publicKey, symbol, tick]);
  return { events, reload: () => setTick((n) => n + 1) };
}
