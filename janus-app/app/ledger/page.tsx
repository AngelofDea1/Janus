"use client";

import React, { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Card, Empty, ErrorState, PageHeader, PageShell, Segmented, Skeleton, TabPanel } from "@/components/ui/kit";
import TokenLogo from "@/components/TokenLogo";
import { routeAsset, useLedger, useProtocol, useSymbolLogos } from "@/lib/hooks";
import { explorerTx, shortAddr } from "@/lib/config";
import { amount, isLegacyRoute, pct, timeAgo } from "@/lib/format";
import type { VaultEvent } from "@/lib/vault";

const TABS = [
  { value: "all", label: "All" },
  { value: "YieldHarvested", label: "Harvests" },
  { value: "Deposited", label: "Deposits" },
  { value: "withdrawals", label: "Withdrawals" },
];

export default function LedgerPage() {
  const [tab, setTab] = useState("all");
  const { data, error, reload } = useLedger();
  const protocol = useProtocol();
  const symFor = (vault: string) => protocol.data?.vaults.find((v) => v.address === vault)?.symbol ?? "";

  const logos = useSymbolLogos([...(data?.events ?? []).map((e) => (e.kind === "YieldHarvested" ? routeAsset(e.route) : "")), "USDC", "USDT"]);
  const events = (data?.events ?? []).filter((e) =>
    e.kind !== "FaucetClaimed" && (tab === "all" || e.kind === tab || (tab === "withdrawals" && (e.kind === "WithdrawalRequested" || e.kind === "WithdrawalCompleted"))));

  return (
    <PageShell wide>
      <PageHeader title="Ledger" sub="Every harvest, deposit and withdrawal, decoded from the vault program on Solana." />
      <Segmented value={tab} onValueChange={setTab} items={TABS}>
        <TabPanel value={tab}>
          {!data ? (error ? <Card><ErrorState text={error} onRetry={reload} /></Card> : <div className="space-y-2">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-16 rounded-2xl" />)}</div>) : (
            <Card className="overflow-hidden">
              {events.length === 0 ? <Empty title="Nothing here yet" body="Events appear seconds after they confirm on-chain." /> : events.map((e) => <Line key={e.sig + e.kind} e={e} sym={"vault" in e ? symFor(e.vault) : ""} logos={logos} />)}
            </Card>
          )}
        </TabPanel>
      </Segmented>
      <p className="mt-6 text-center text-xs text-muted">On devnet the keeper settles PnL that a hedged pair would have earned at live CoinGecko rates. Each harvest names the pair it priced. Harvests marked Keeper v1 came from the earlier keeper and are kept for the record.</p>
    </PageShell>
  );
}

function Line({ e, sym, logos }: { e: VaultEvent; sym: string; logos: Record<string, { image: string }> }) {
  let title = "", sub = "", value = "";
  const asset = e.kind === "YieldHarvested" ? routeAsset(e.route) || sym : sym;
  switch (e.kind) {
    case "YieldHarvested":
      title = e.route || "Harvest";
      sub = isLegacyRoute(e.route) ? `Keeper v1, before CoinGecko pricing · ${amount(e.fee, 6)} to insurance` : `${pct(e.spreadBps / 100, 1)} gross APR · ${amount(e.fee, 6)} to insurance`;
      value = `+${amount(e.amount - e.fee, 6)} ${sym}`;
      break;
    case "Deposited": title = "Deposit"; sub = shortAddr(e.user); value = `${amount(e.assets)} ${sym}`; break;
    case "WithdrawalRequested": title = "Withdrawal requested"; sub = shortAddr(e.user); value = `${amount(e.assets)} ${sym}`; break;
    case "WithdrawalCompleted": title = "Withdrawal claimed"; sub = shortAddr(e.user); value = `${amount(e.assets)} ${sym}`; break;
    case "AdminAction": title = e.action; sub = shortAddr(e.actor); value = ""; break;
    default: return null;
  }
  return (
    <a href={explorerTx(e.sig)} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-4 px-5 py-4 border-b last:border-b-0 border-borderLine hover:bg-white/[0.02] transition-colors">
      <div className="flex items-center gap-3 min-w-0">
        <TokenLogo src={logos[asset]?.image} label={asset || "?"} size={32} />
        <div className="min-w-0">
          <div className="font-medium truncate">{title}</div>
          <div className="text-xs text-muted mt-0.5 truncate num">{sub}</div>
        </div>
      </div>
      <div className="flex items-center gap-3 shrink-0 text-right">
        <div>
          <div className="text-sm font-semibold num">{value}</div>
          <div className="text-xs text-muted mt-0.5 num">{timeAgo(e.ts)}</div>
        </div>
        <ArrowUpRight className="w-4 h-4 text-muted" aria-label="View on Solscan" />
      </div>
    </a>
  );
}
