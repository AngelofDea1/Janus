"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useAnchorWallet, useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import * as Tabs from "@radix-ui/react-tabs";
import NumberFlow from "@number-flow/react";
import { ArrowUpRight } from "lucide-react";
import ConnectWallet from "@/components/ConnectWallet";
import { CLUSTER } from "@/lib/solana";
import { usd } from "@/lib/format";
import { useVault } from "@/lib/use-vault";
import { useTx } from "@/lib/use-tx";
import { JANUS_USDC_MINT, ata, claimPda, configPda, getJanusProgram, toBaseUnits, withdrawalPda } from "@/lib/janus-chain";
import { Notice, Skeleton } from "@/components/ui/kit";

export default function VaultPage() {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  const { publicKey, connected } = useWallet();
  const vault = useVault();
  const { busy, run } = useTx(vault.refresh);
  const [mode, setMode] = useState<"deposit" | "withdraw">("deposit");
  const [amount, setAmount] = useState("");

  const price = vault.sharePrice;
  const n = parseFloat(amount) || 0;
  const out = useMemo(() => (mode === "deposit" ? n / price : n * price), [n, price, mode]);
  const max = mode === "deposit" ? vault.walletUsdc : vault.walletShares;
  const over = n > max + 1e-9;
  const ready = !!vault.shareMint && !!vault.vaultTokens && !vault.paused;

  const submit = async () => {
    if (!publicKey || !wallet || !vault.shareMint || !vault.vaultTokens) return;
    const program = getJanusProgram(connection, wallet);
    const ok = mode === "deposit"
      ? await run("Deposit", () =>
          program.methods.deposit(toBaseUnits(amount)).accountsPartial({
            user: publicKey, config: configPda(), vault: vault.vaultAddress, assetMint: JANUS_USDC_MINT,
            shareMint: vault.shareMint!, vaultTokens: vault.vaultTokens!,
            userAsset: ata(JANUS_USDC_MINT, publicKey), userShares: ata(vault.shareMint!, publicKey),
          }).rpc())
      : await run("Withdrawal request", async () => {
          // the request PDA is seeded by the vault's next request id, so read it fresh
          const v = await program.account.vault.fetch(vault.vaultAddress);
          return program.methods.requestWithdrawal(toBaseUnits(amount)).accountsPartial({
            user: publicKey, vault: vault.vaultAddress, shareMint: vault.shareMint!,
            userShares: ata(vault.shareMint!, publicKey), request: withdrawalPda(vault.vaultAddress, v.nextRequestId),
          }).rpc();
        });
    if (ok) setAmount("");
  };

  const faucet = () => {
    if (!publicKey || !wallet) return;
    return run("Test USDC", () =>
      getJanusProgram(connection, wallet).methods.faucet().accountsPartial({
        user: publicKey, config: configPda(), mint: JANUS_USDC_MINT,
        userToken: ata(JANUS_USDC_MINT, publicKey), claim: claimPda(publicKey),
      }).rpc());
  };

  const cta = vault.paused ? "Vault paused" : over ? (mode === "deposit" ? "Insufficient USDC" : "More than you hold") : n <= 0 ? "Enter an amount" : busy ? "Confirming…" : mode === "deposit" ? "Deposit" : "Request withdrawal";

  return (
    <div className="flex-1 flex flex-col items-center px-4 pt-28 sm:pt-32 pb-20">
      <h1 className="font-heading font-extrabold text-4xl sm:text-5xl tracking-tight">Vault</h1>
      <p className="mt-3 text-muted text-center">Deposit USDC. Receive jUSDC.</p>

      <Tabs.Root value={mode} onValueChange={(v) => { setMode(v as typeof mode); setAmount(""); }}
        className="mt-10 w-full max-w-md rounded-3xl border border-borderLine bg-panel p-4 sm:p-5">
        <Tabs.List className="grid grid-cols-2 p-1 rounded-full bg-background border border-borderLine">
          {["deposit", "withdraw"].map((m) => (
            <Tabs.Trigger key={m} value={m}
              className="h-11 rounded-full text-sm font-semibold capitalize text-muted transition-colors hover:text-foreground data-[state=active]:bg-white/10 data-[state=active]:text-foreground">
              {m}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <label className="mt-4 block rounded-2xl bg-background border border-borderLine p-4 focus-within:border-accent/60 transition-colors">
          <div className="flex justify-between text-xs text-muted">
            <span>{mode === "deposit" ? "Amount (USDC)" : "Amount (jUSDC)"}</span>
            <span className="num">{!connected ? "Balance —" : mode === "deposit" ? `Balance ${usd(vault.walletUsdc)}` : `Held ${vault.walletShares.toLocaleString("en-US", { maximumFractionDigits: 4 })}`}</span>
          </div>
          <div className="mt-2 flex items-center gap-3">
            <input type="number" inputMode="decimal" min="0" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)}
              className="w-full bg-transparent text-3xl font-heading font-bold outline-none placeholder:text-muted/40 num" />
            {max > 0 && (
              <button type="button" onClick={() => setAmount(String(max))} className="h-9 px-3.5 text-xs font-semibold text-muted hover:text-foreground rounded-full border border-borderLine">Max</button>
            )}
          </div>
        </label>

        <dl className="mt-4 px-1 space-y-2 text-sm">
          <div className="flex justify-between items-baseline">
            <dt className="text-muted">You receive</dt>
            <dd className="font-semibold num"><NumberFlow value={out} format={{ maximumFractionDigits: 4 }} /> <span className="text-muted">{mode === "deposit" ? "jUSDC" : "USDC"}</span></dd>
          </div>
          <div className="flex justify-between"><dt className="text-muted">jUSDC price</dt><dd className="num">{vault.loading ? <Skeleton className="h-4 w-16" /> : usd(price, 4)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">{mode === "deposit" ? "30d APY" : "Unlocks in"}</dt><dd className="num">{mode === "deposit" ? `${vault.apyPct.toFixed(1)}%` : `${Math.round(vault.withdrawalDelay / 3600)} hours`}</dd></div>
        </dl>

        <div className="mt-5">
          {!connected ? (
            <ConnectWallet className="!w-full !h-12" />
          ) : (
            <button onClick={submit} disabled={n <= 0 || over || busy || !ready}
              className="w-full h-12 rounded-full bg-accent hover:bg-accentHover disabled:opacity-40 disabled:hover:bg-accent text-white font-semibold transition-colors">
              {cta}
            </button>
          )}
        </div>
      </Tabs.Root>

      <div className="mt-6 flex flex-col items-center gap-3 text-sm">
        {vault.error && <Notice>Could not read the vault from Solana {CLUSTER}. Check your connection and try again.</Notice>}
        {CLUSTER === "devnet" && <Notice>Devnet: test USDC only, no real funds</Notice>}
        <div className="flex flex-wrap items-center justify-center gap-2 text-muted">
          <Link href="/portfolio" className="h-11 px-3 inline-flex items-center hover:text-foreground transition-colors">Portfolio</Link>
          {CLUSTER === "devnet" && connected && (
            <button onClick={faucet} disabled={busy} className="h-11 px-3 inline-flex items-center hover:text-foreground transition-colors disabled:opacity-40">Get test USDC</button>
          )}
          {CLUSTER === "devnet" && (
            <a href="https://faucet.solana.com/" target="_blank" rel="noreferrer" className="h-11 px-3 inline-flex items-center gap-1 hover:text-foreground transition-colors">
              Devnet SOL <ArrowUpRight className="w-4 h-4" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
