"use client";

import React, { useEffect, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import { Card, Empty, ErrorState, PageHeader, PageShell, Skeleton } from "@/components/ui/kit";
import TokenLogo from "@/components/TokenLogo";
import { useLedger, type LedgerRow } from "@/lib/hooks";
import { explorerAddr, explorerTx, shortAddr } from "@/lib/config";
import { amount, isLegacyRoute, pct, timeAgo } from "@/lib/format";

const PER_PAGE = 15;

export default function LedgerPage() {
  const { data, error, reload } = useLedger();
  const [page, setPage] = useState(0);
  const [showV1, setShowV1] = useState(false);
  const all = data?.events ?? [];
  // harvests from the first keeper (before CoinGecko pricing and the Solana-only venue list) are kept for the record but folded away
  const v1 = all.filter((e) => e.kind === "YieldHarvested" && isLegacyRoute(e.route));
  const rows = showV1 ? all : all.filter((e) => !(e.kind === "YieldHarvested" && isLegacyRoute(e.route)));
  const v1Range = v1.length ? `${new Date(Math.min(...v1.map((e) => e.ts))).toLocaleDateString("en-US", { month: "short", day: "numeric" })} to ${new Date(Math.max(...v1.map((e) => e.ts))).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : "";
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  useEffect(() => { if (page > pages - 1) setPage(pages - 1); }, [page, pages]);
  const view = rows.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);

  return (
    <PageShell wide>
      <PageHeader title="Ledger" sub="Every harvest, deposit and withdrawal, decoded from the vault program on Solana." />
      {!data ? (error ? <Card><ErrorState text={error} onRetry={reload} /></Card> : <Card className="p-5 space-y-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12" />)}</Card>) : all.length === 0 ? (
        <Card><Empty title="Nothing here yet" body="Events appear seconds after they confirm on-chain." /></Card>
      ) : (
        <>
          <Card className="overflow-hidden">
            <table className="w-full text-sm">
              <caption className="sr-only">Vault program events, newest first</caption>
              <thead className="hidden md:table-header-group">
                <tr className="text-xs text-muted border-b border-borderLine">
                  <th scope="col" className="text-left font-normal px-5 py-3">Event</th>
                  <th scope="col" className="text-left font-normal px-3 py-3">Details</th>
                  <th scope="col" className="text-right font-normal px-3 py-3">Amount</th>
                  <th scope="col" className="text-right font-normal px-3 py-3">Time</th>
                  <th scope="col" className="w-14 px-5 py-3"><span className="sr-only">Transaction</span></th>
                </tr>
              </thead>
              <tbody>{view.map((e) => <Line key={e.sig + e.kind} e={e} />)}</tbody>
            </table>
          </Card>

          <nav aria-label="Ledger pages" className="mt-4 flex items-center justify-center gap-3">
            <button onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0} aria-label="Newer events"
              className="w-11 h-11 rounded-full border border-borderLine inline-flex items-center justify-center hover:bg-white/5 disabled:opacity-30 disabled:pointer-events-none transition-colors">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm text-muted num min-w-28 text-center">Page {page + 1} of {pages}</span>
            <button onClick={() => setPage((p) => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1} aria-label="Older events"
              className="w-11 h-11 rounded-full border border-borderLine inline-flex items-center justify-center hover:bg-white/5 disabled:opacity-30 disabled:pointer-events-none transition-colors">
              <ChevronRight className="w-4 h-4" />
            </button>
          </nav>
          <p className="mt-2 text-center text-xs text-muted num">{rows.length} events · newest first</p>
          {v1.length > 0 && (
            <div className="mt-6 mx-auto max-w-2xl rounded-2xl border border-borderLine bg-panel p-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
              <div className="text-sm">
                <div className="font-semibold">Keeper v1 history</div>
                <div className="text-xs text-muted mt-0.5 num">{v1.length} harvests from the first keeper, {v1Range}.</div>
              </div>
              <button onClick={() => { setShowV1((v) => !v); setPage(0); }} aria-pressed={showV1} className="h-11 px-5 shrink-0 rounded-full border border-borderLine text-sm font-semibold hover:bg-white/5">{showV1 ? "Hide them" : "Show them"}</button>
            </div>
          )}
        </>
      )}
    </PageShell>
  );
}

function describe(e: LedgerRow): { title: string; detail: React.ReactNode; value: string } | null {
  const sym = e.symbol;
  const who = (a: string) => <a href={explorerAddr(a)} target="_blank" rel="noreferrer" className="addr hover:text-foreground">{shortAddr(a)}</a>;
  switch (e.kind) {
    case "YieldHarvested": {
      const legacy = isLegacyRoute(e.route);
      return {
        title: "Harvest",
        detail: <><span className="text-foreground/90">{e.route}</span><span className="block text-xs text-muted num">{legacy ? "Keeper v1 · " : ""}{pct(e.spreadBps / 100, 1)} gross APR · {amount(e.fee, 6)} {sym} to insurance</span></>,
        value: `+${amount(e.amount - e.fee, 6)} ${sym}`,
      };
    }
    case "Deposited": return { title: "Deposit", detail: who(e.user), value: `${amount(e.assets)} ${sym}` };
    case "WithdrawalRequested": return { title: "Withdrawal requested", detail: who(e.user), value: `${amount(e.assets)} ${sym}` };
    case "WithdrawalCompleted": return { title: "Withdrawal claimed", detail: who(e.user), value: `${amount(e.assets)} ${sym}` };
    case "AdminAction": return { title: "Admin action", detail: <span>{e.action} · {who(e.actor)}</span>, value: "" };
    default: return null;
  }
}

function Line({ e }: { e: LedgerRow }) {
  const d = describe(e);
  if (!d) return null;
  return (
    <tr className="border-b last:border-b-0 border-borderLine hover:bg-white/[0.02] transition-colors align-middle">
      <td className="pl-4 pr-2 md:px-5 py-3.5 w-full max-w-0 md:w-auto md:max-w-none">
        <div className="flex items-center gap-3 min-w-0">
          <TokenLogo src={e.image} label={e.asset || "?"} size={32} />
          <div className="min-w-0">
            <div className="font-medium truncate">{d.title}</div>
            {/* phones: details and time under the title */}
            <div className="md:hidden text-xs text-muted truncate">{d.detail}</div>
          </div>
        </div>
      </td>
      <td className="hidden md:table-cell px-3 py-3.5 text-sm text-muted max-w-[22rem] truncate">{d.detail}</td>
      <td className="px-2 md:px-3 py-3.5 text-right font-semibold num whitespace-nowrap">
        {d.value}
        <div className="md:hidden text-xs text-muted font-normal">{timeAgo(e.ts)}</div>
      </td>
      <td className="hidden md:table-cell px-3 py-3.5 text-right text-xs text-muted num whitespace-nowrap">{timeAgo(e.ts)}</td>
      <td className="pr-3 md:px-5 py-3.5 text-right">
        <a href={explorerTx(e.sig)} target="_blank" rel="noreferrer" aria-label="View transaction on Solscan" className="w-9 h-9 rounded-full inline-flex items-center justify-center text-muted hover:text-foreground hover:bg-white/5">
          <ArrowUpRight className="w-4 h-4" />
        </a>
      </td>
    </tr>
  );
}
