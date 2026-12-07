"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import { useAnchorWallet, useConnection, useWallet } from "@solana/wallet-adapter-react";
import ConnectWallet from "@/components/ConnectWallet";
import { usd } from "@/lib/format";
import { useVault } from "@/lib/use-vault";
import { useTx } from "@/lib/use-tx";
import { JANUS_USDC_MINT, ata, getJanusProgram } from "@/lib/janus-chain";
import { btnPrimary, Card, Empty, Notice, PageHeader, PageShell, SectionTitle, Skeleton, StatCell, StatRow } from "@/components/ui/kit";

function countdown(ms: number) {
  if (ms <= 0) return "Ready";
  const h = Math.floor(ms / 3600e3), m = Math.floor((ms % 3600e3) / 60e3);
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : h > 0 ? `${h}h ${m}m` : `${Math.max(m, 1)}m`;
}

export default function PortfolioPage() {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  const { publicKey, connected } = useWallet();
  const vault = useVault();
  const { busy, run } = useTx(vault.refresh);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(i); }, []);

  const value = vault.walletShares * vault.sharePrice;
  const daily = (value * vault.apyPct) / 100 / 365;
  const open = vault.requests.filter((w) => !w.completed);
  const done = vault.requests.filter((w) => w.completed);
  const delayMs = vault.withdrawalDelay * 1000;

  const claim = (address: string) => {
    if (!publicKey || !wallet || !vault.vaultTokens) return;
    return run("Claim", () =>
      getJanusProgram(connection, wallet).methods.completeWithdrawal().accountsPartial({
        user: publicKey, vault: vault.vaultAddress, vaultTokens: vault.vaultTokens!, request: new PublicKey(address),
        assetMint: JANUS_USDC_MINT, userAsset: ata(JANUS_USDC_MINT, publicKey),
      }).rpc());
  };

  if (!connected) {
    return (
      <PageShell>
        <PageHeader title="Portfolio" sub="Connect a wallet to see your position and withdrawals." />
        <Card><Empty title="No wallet connected" body="Your balance, earnings and exit queue show up here." action={<ConnectWallet />} /></Card>
      </PageShell>
    );
  }

  if (vault.loading) {
    return (
      <PageShell>
        <PageHeader title="Portfolio" sub="Your position in the Janus vault." />
        <Skeleton className="h-24" />
      </PageShell>
    );
  }

  return (
    <PageShell>
      <PageHeader title="Portfolio" sub="Your position in the Janus vault." />
      {vault.error && <div className="mb-6"><Notice>Could not read your position from Solana. Try again shortly.</Notice></div>}

      <StatRow cols={3}>
        <StatCell label="Value" value={usd(value)} />
        <StatCell label="jUSDC" value={vault.walletShares.toLocaleString("en-US", { maximumFractionDigits: 2 })} />
        <StatCell label="jUSDC price" value={usd(vault.sharePrice, 4)} />
      </StatRow>
      <p className="mt-3 text-center text-xs text-muted num">≈ {usd(daily)} per day · {usd(daily * 30)} per month at {vault.apyPct.toFixed(1)}% APY (variable)</p>

      {vault.walletShares === 0 && vault.requests.length === 0 && (
        <Card className="mt-8"><Empty title="No position yet" body="Deposit USDC to start earning the funding spread." action={<Link href="/app" className={btnPrimary}>Open vault</Link>} /></Card>
      )}

      {open.length > 0 && (
        <>
          <SectionTitle>Withdrawal queue</SectionTitle>
          <div className="space-y-3">
            {open.map((w) => {
              const left = w.unlockTime * 1000 - now, isReady = left <= 0;
              const pct = Math.min(100, Math.max(0, ((delayMs - left) / delayMs) * 100));
              return (
                <Card key={w.id} className="p-5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="font-heading font-bold text-lg num">{usd(w.assets)}</div>
                      <div className="text-xs text-muted num">{w.shares.toLocaleString("en-US", { maximumFractionDigits: 4 })} jUSDC</div>
                    </div>
                    <button disabled={!isReady || busy} onClick={() => claim(w.address.toBase58())} className={`${btnPrimary} !h-11 !px-6`}>
                      {isReady ? (busy ? "Confirming…" : "Claim") : countdown(left)}
                    </button>
                  </div>
                  <div className="mt-4 h-1.5 rounded-full bg-white/10 overflow-hidden" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Withdrawal delay">
                    <div className="h-full bg-accent transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {done.length > 0 && (
        <>
          <SectionTitle>Claimed</SectionTitle>
          <Card className="overflow-hidden">
            {done.map((w) => (
              <div key={w.id} className="flex justify-between px-5 py-4 border-b last:border-b-0 border-borderLine text-sm">
                <span className="text-muted num">{w.shares.toLocaleString("en-US", { maximumFractionDigits: 4 })} jUSDC</span>
                <span className="font-semibold num">{usd(w.assets)}</span>
              </div>
            ))}
          </Card>
        </>
      )}
    </PageShell>
  );
}
