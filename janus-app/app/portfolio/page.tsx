"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { ArrowUpRight, Loader2 } from "lucide-react";
import ConnectWallet from "@/components/ConnectWallet";
import { ASSETS, explorerTx, type AssetSymbol } from "@/lib/config";
import { instructions } from "@/lib/vault";
import { useNow, useProtocol, useSend, useUserHistory, useUserVault, useLogos } from "@/lib/hooks";
import { amount, duration, pct, timeAgo } from "@/lib/format";
import TokenLogo from "@/components/TokenLogo";
import { btnPrimary, Card, Empty, PageHeader, PageShell, SectionTitle, Skeleton, StatCell, StatRow, Toggle } from "@/components/ui/kit";

const SYMBOLS = ["USDC", "USDT"] as const;
const COIN_IDS = { USDC: "usd-coin", USDT: "tether" } as const;

export default function PortfolioPage() {
  const { connection } = useConnection();
  const { publicKey, connected } = useWallet();
  const [symbol, setSymbol] = useState<AssetSymbol>("USDC");
  const protocol = useProtocol();
  const logos = useLogos(["usd-coin", "tether"]);
  const user = useUserVault(symbol);
  const history = useUserHistory(symbol);
  const { send, busy } = useSend();
  const now = useNow(1000);

  if (!connected || !publicKey) {
    return (
      <PageShell>
        <PageHeader title="Portfolio" sub="Your position, earnings and withdrawal queue." />
        <Card><Empty title="No wallet connected" body="Connect to see your balance, earnings and exits." action={<ConnectWallet />} /></Card>
      </PageShell>
    );
  }

  const a = ASSETS[symbol];
  const vault = protocol.data?.vaults.find((v) => v.symbol === symbol);
  const price = vault?.sharePrice ?? 1;
  const d = user.data;
  const value = (d?.shares ?? 0) * price;

  // Cost basis from this wallet's own on-chain history for this vault
  const mine = (history.events ?? []).filter((e) => "vault" in e && e.vault === vault?.address);
  const deposited = mine.filter((e) => e.kind === "Deposited").reduce((s, e) => s + (e as { assets: number }).assets, 0);
  const requested = mine.filter((e) => e.kind === "WithdrawalRequested").reduce((s, e) => s + (e as { assets: number }).assets, 0);
  const earned = value + requested - deposited;
  const daily = vault && vault.apyPct > 0 ? (value * vault.apyPct) / 100 / 365 : 0;

  const open = d?.requests.filter((r) => !r.completed) ?? [];
  const done = d?.requests.filter((r) => r.completed) ?? [];

  const claim = async (address: string, assets: number) => {
    const sig = await send("Claim", () => instructions.completeWithdrawal(connection, publicKey, symbol, new PublicKey(address)), `Claimed ${amount(assets)} ${symbol}`);
    if (sig) { user.reload(); protocol.reload(); history.reload(); }
  };

  return (
    <PageShell>
      <PageHeader title="Portfolio" sub="Your position in the Janus vault, read live from Solana." />
      <div className="flex justify-center mb-6"><Toggle label="Vault asset" value={symbol} options={SYMBOLS} onChange={setSymbol} icons={stableIcons(logos)} /></div>

      {!d ? <Skeleton className="h-24 rounded-3xl" /> : (
        <StatRow cols={3}>
          <StatCell label={`Value (${symbol})`} value={amount(value)} />
          <StatCell label="Earned" value={!history.events ? "…" : deposited ? `${earned >= 0 ? "" : "-"}${amount(Math.abs(earned), 4)}` : "0"} hint={history.events && !deposited && d.shares > 0 ? "History older than 100 transactions" : undefined} />
          <StatCell label={a.share} value={amount(d.shares, 4)} />
        </StatRow>
      )}
      {daily > 0 && <p className="mt-3 text-center text-xs text-muted num">About {amount(daily, 4)} {symbol} a day at the trailing {pct(vault!.apyPct)} APY. Yield is variable.</p>}

      {d && d.shares === 0 && open.length === 0 && done.length === 0 && (
        <Card className="mt-8"><Empty title="No position yet" body={`Deposit ${symbol} to start earning the funding spread.`} action={<Link href="/app" className={btnPrimary}>Open Trade</Link>} /></Card>
      )}

      {open.length > 0 && (
        <>
          <SectionTitle>Withdrawal queue</SectionTitle>
          <div className="space-y-3">
            {open.map((r) => {
              const left = r.unlockTime - now, ready = left <= 0;
              const total = Math.max(1, r.unlockTime - r.requestTime);
              const progress = Math.min(100, Math.max(0, ((total - left) / total) * 100));
              return (
                <Card key={r.address} className="p-5">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0"><TokenLogo src={logos[COIN_IDS[symbol]]?.image} label={symbol} size={32} /><div className="min-w-0">
                      <div className="font-heading font-bold text-lg num">{amount(r.assets)} {symbol}</div>
                      <div className="text-xs text-muted num">Request #{r.id} · {amount(r.shares, 4)} {a.share} burned</div>
                    </div></div>
                    <button disabled={!ready || !!busy} onClick={() => claim(r.address, r.assets)} className={`${btnPrimary} !h-11 !px-6 shrink-0`}>
                      {busy === "Claim" ? <Loader2 className="w-4 h-4 animate-spin" /> : ready ? "Claim" : duration(left)}
                    </button>
                  </div>
                  <div className="mt-4 h-1.5 rounded-full bg-white/10 overflow-hidden" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100} aria-label="Time until claim">
                    <div className="h-full bg-accent transition-[width] duration-1000" style={{ width: `${progress}%` }} />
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
            {done.map((r) => (
              <div key={r.address} className="flex justify-between px-5 py-4 border-b last:border-b-0 border-borderLine text-sm">
                <span className="text-muted num">#{r.id} · {new Date(r.requestTime).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                <span className="font-semibold num">{amount(r.assets)} {symbol}</span>
              </div>
            ))}
          </Card>
        </>
      )}

      {mine.length > 0 && (
        <>
          <SectionTitle>Activity</SectionTitle>
          <Card className="overflow-hidden">
            {mine.slice(0, 12).map((e) => (
              <a key={e.sig + e.kind} href={explorerTx(e.sig)} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-4 px-5 py-4 border-b last:border-b-0 border-borderLine text-sm hover:bg-white/[0.02]">
                <span className="flex items-center gap-3"><TokenLogo src={logos[COIN_IDS[symbol]]?.image} label={symbol} size={28} />{e.kind === "Deposited" ? "Deposit" : e.kind === "WithdrawalRequested" ? "Withdrawal requested" : "Claimed"}</span>
                <span className="flex items-center gap-3 text-muted num">
                  {"assets" in e && <span className="text-foreground font-medium">{amount(e.assets)} {symbol}</span>}
                  <span className="hidden sm:inline">{timeAgo(e.ts)}</span>
                  <ArrowUpRight className="w-4 h-4" />
                </span>
              </a>
            ))}
          </Card>
        </>
      )}
      {user.error && <p className="mt-6 text-center text-xs text-muted">{user.error}</p>}
    </PageShell>
  );
}

function stableIcons(logos: Record<string, { image: string }>) {
  return Object.fromEntries(SYMBOLS.map((s) => [s, <TokenLogo key={s} src={logos[COIN_IDS[s]]?.image} label={s} size={20} />])) as Record<(typeof SYMBOLS)[number], React.ReactNode>;
}
