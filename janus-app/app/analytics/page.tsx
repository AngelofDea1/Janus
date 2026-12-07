"use client";

import React, { useMemo, useState } from "react";
import { compactUsd, usd } from "@/lib/format";
import { useRates, useStats, Rate } from "@/lib/hooks";
import { sampleApy, sampleTvl } from "@/lib/sample-data";
import AreaChart from "@/components/ui/AreaChart";
import { Card, Notice, PageHeader, PageShell, SectionTitle, Segmented, Skeleton, StatCell, StatRow, TabPanel } from "@/components/ui/kit";

const pct = (n: number, d = 3) => `${n.toFixed(d)}%`;

function Calculator({ rates }: { rates: Rate[] }) {
  const [amount, setAmount] = useState("10000");
  const [asset, setAsset] = useState<string>("");
  const sel = rates.find((r) => r.asset === asset) ?? [...rates].sort((a, b) => b.spread - a.spread)[0];
  const n = parseFloat(amount) || 0;
  // Delta-neutral: capital is split across two legs, so the spread earns on notional = amount (1x, no leverage).
  const perPeriod = sel ? (n * sel.spread) / 100 : 0;
  const rows = [
    ["Every 8 hours", perPeriod],
    ["Daily", perPeriod * 3],
    ["Monthly", perPeriod * 3 * 30],
    ["Yearly", perPeriod * 3 * 365],
  ] as const;
  return (
    <Card className="p-5 sm:p-7">
      <div className="grid sm:grid-cols-2 gap-5">
        <label className="block">
          <span className="text-xs text-muted">Deposit (USDC)</span>
          <input type="number" inputMode="decimal" min="0" value={amount} onChange={(e) => setAmount(e.target.value)}
            className="mt-2 w-full h-12 rounded-2xl bg-background border border-borderLine px-4 font-heading font-bold text-xl num outline-none focus:border-accent/60" />
        </label>
        <label className="block">
          <span className="text-xs text-muted">Asset</span>
          <select value={sel?.asset ?? ""} onChange={(e) => setAsset(e.target.value)}
            className="mt-2 w-full h-12 rounded-2xl bg-background border border-borderLine px-4 font-semibold outline-none focus:border-accent/60 appearance-none">
            {rates.map((r) => <option key={r.asset} value={r.asset}>{r.asset} · {pct(r.spread)} / 8h</option>)}
          </select>
        </label>
      </div>
      {sel && <p className="mt-5 text-sm text-muted text-center">Short {sel.asset} on {sel.short}, long on {sel.long}</p>}
      <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-px rounded-2xl overflow-hidden bg-borderLine border border-borderLine">
        {rows.map(([l, v]) => (
          <div key={l} className="bg-background p-4 text-center">
            <div className="font-heading font-bold num">{usd(v)}</div>
            <div className="mt-1 text-xs text-muted">{l}</div>
          </div>
        ))}
      </div>
      <p className="mt-4 text-[11px] text-muted/70 text-center">Estimate from the current spread, before the 5% performance fee. Rates change every funding period.</p>
    </Card>
  );
}

export default function AnalyticsPage() {
  const stats = useStats();
  const rates = useRates();
  const [range, setRange] = useState("apy");
  const apy = useMemo(sampleApy, []);
  const tvl = useMemo(sampleTvl, []);
  const sorted = useMemo(() => [...(rates?.rates ?? [])].sort((a, b) => b.spread - a.spread), [rates]);
  const best = sorted[0];

  return (
    <PageShell wide>
      <PageHeader title="Analytics" sub="Vault performance and the funding spreads the keeper is working with." />
      {(stats?.preview ?? true) && <div className="mb-6"><Notice>Preview data until the program and keeper are live</Notice></div>}

      <StatRow cols={4}>
        <StatCell label="TVL" value={stats ? compactUsd(stats.tvl) : "—"} />
        <StatCell label="30d APY" value={stats ? `${stats.apy.toFixed(1)}%` : "—"} />
        <StatCell label="Insurance fund" value={stats ? compactUsd(stats.insuranceFund) : "—"} />
        <StatCell label="Executions" value={stats ? stats.executions.toLocaleString() : "—"} />
      </StatRow>

      <SectionTitle>History</SectionTitle>
      <Card className="p-5 sm:p-7">
        <Segmented value={range} onValueChange={setRange} items={[{ value: "apy", label: "APY" }, { value: "tvl", label: "TVL" }]}>
          <TabPanel value="apy"><AreaChart data={apy} format={(v) => `${v.toFixed(1)}%`} /></TabPanel>
          <TabPanel value="tvl"><AreaChart data={tvl} format={(v) => compactUsd(v)} /></TabPanel>
        </Segmented>
      </Card>

      <SectionTitle>Profit calculator</SectionTitle>
      {rates ? <Calculator rates={rates.rates} /> : <Skeleton className="h-64" />}

      <SectionTitle right={best && <span className="text-xs text-muted">Best now: <span className="text-foreground font-semibold">{best.asset}</span></span>}>Market monitor</SectionTitle>
      <Card className="overflow-hidden">
        <div className="hidden sm:grid grid-cols-[.8fr_1.2fr_1.2fr_.8fr_.8fr] gap-3 px-5 py-3 text-xs text-muted border-b border-borderLine">
          <span>Asset</span><span>Short leg</span><span>Long leg</span><span className="text-right">Spread / 8h</span><span className="text-right">Proj. APY</span>
        </div>
        {!rates ? <div className="p-5 space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} />)}</div> : sorted.map((r) => (
          <div key={r.asset} className="grid grid-cols-2 sm:grid-cols-[.8fr_1.2fr_1.2fr_.8fr_.8fr] gap-x-3 gap-y-1 px-5 py-4 border-b last:border-b-0 border-borderLine items-center text-sm">
            <span className="font-semibold">{r.asset}</span>
            <span className="text-right sm:text-left text-muted sm:order-none">{r.short} <span className="num">{pct(r.shortRate)}</span></span>
            <span className="text-muted col-span-1">{r.long} <span className="num">{pct(r.longRate)}</span></span>
            <span className="text-right font-semibold num">{pct(r.spread)}</span>
            <span className="text-right num col-span-2 sm:col-span-1">{r.apy.toFixed(0)}%</span>
          </div>
        ))}
      </Card>
      {rates?.demo && <p className="mt-3 text-center text-[11px] text-muted/70">Sample rates. Live rates come from the keeper.</p>}
    </PageShell>
  );
}
