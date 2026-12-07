"use client";

import React, { useEffect, useState } from "react";
import { explorerTx } from "@/lib/solana";
import { spreadPct, timeAgo, usd } from "@/lib/format";

interface Exec { id: string; asset: string; route: string; spread: string; volume: number; yieldAmount: number; timestamp: number; status?: string }

export default function LedgerPage() {
  const [rows, setRows] = useState<Exec[] | null>(null);
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    fetch("/api/executions").then((r) => r.json()).then((j) => { setRows(j.executions || []); setDemo(!!j.demo); }).catch(() => setRows([]));
  }, []);

  const totalYield = (rows ?? []).reduce((s, r) => s + r.yieldAmount, 0);

  return (
    <div className="flex-1 px-4 pt-28 sm:pt-32 pb-24 max-w-4xl w-full mx-auto text-center">
      <h1 className="font-heading font-extrabold text-4xl sm:text-5xl tracking-tight">Ledger</h1>
      <p className="mt-3 text-muted">Every execution the keeper makes, logged on Solana.</p>
      {demo && <p className="mt-3 inline-block text-xs text-muted border border-borderLine rounded-full px-3 py-1">Sample data. Real rows appear once the Solana keeper is running.</p>}
      {rows && rows.length > 0 && (
        <p className="mt-6 text-sm text-muted">Total booked <span className="text-foreground font-bold num">{usd(totalYield)}</span> across <span className="text-foreground font-bold num">{rows.length}</span> executions</p>
      )}

      <div className="mt-8 rounded-3xl border border-borderLine bg-panel overflow-hidden text-left">
        <div className="hidden sm:grid grid-cols-[1fr_1.6fr_.8fr_.8fr_.8fr] gap-3 px-5 py-3 text-xs text-muted border-b border-borderLine">
          <span>Asset</span><span>Route</span><span className="text-right">Spread</span><span className="text-right">Yield</span><span className="text-right">When</span>
        </div>
        {rows === null ? (
          <div className="p-5 space-y-3">{[0, 1, 2, 3].map((i) => <div key={i} className="h-12 rounded-xl bg-white/5 animate-pulse" />)}</div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center text-muted text-sm">No executions yet.</div>
        ) : rows.map((r) => (
          <a key={r.id} href={r.id.startsWith("sample") ? undefined : explorerTx(r.id)} target="_blank" rel="noreferrer"
            className="grid grid-cols-2 sm:grid-cols-[1fr_1.6fr_.8fr_.8fr_.8fr] gap-x-3 gap-y-1 px-5 py-4 border-b last:border-b-0 border-borderLine hover:bg-white/[0.02] transition-colors items-center">
            <span className="font-semibold">{r.asset}</span>
            <span className="text-sm text-muted sm:order-none order-last col-span-2 sm:col-span-1">{r.route}</span>
            <span className="text-right text-sm font-semibold num">{spreadPct(r.spread)}</span>
            <span className="text-right text-sm num hidden sm:block">{usd(r.yieldAmount)}</span>
            <span className="text-right text-xs text-muted num hidden sm:block">{timeAgo(r.timestamp)}</span>
          </a>
        ))}
      </div>
    </div>
  );
}
