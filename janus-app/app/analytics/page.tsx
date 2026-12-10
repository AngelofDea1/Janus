"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import AreaChart from "@/components/ui/AreaChart";
import CoinGeckoCredit from "@/components/CoinGeckoCredit";
import TokenLogo from "@/components/TokenLogo";
import OpportunityDialog from "@/components/OpportunityDialog";
import { Card, Empty, ErrorState, PageHeader, PageShell, SectionTitle, Skeleton, StatCell, StatRow, Toggle } from "@/components/ui/kit";
import { useJson, useMarket, useProtocol, type Market } from "@/lib/hooks";
import { projectPosition } from "@/lib/funding";
import { amount, compactUsd, hours, pct, signedPct, timeAgo, usd } from "@/lib/format";

type Opp = Market["opportunities"][number];
const PAGE = 10;

export default function AnalyticsPage() {
  const market = useMarket();
  const m = market.data;
  const [open, setOpen] = useState<Opp | null>(null);
  const [modelId, setModelId] = useState<string | null>(null);
  const calcRef = useRef<HTMLDivElement>(null);

  const best = m?.opportunities.find((o) => o.tradable) ?? m?.opportunities[0];
  const model = (id: string) => {
    setModelId(id);
    setOpen(null);
    setTimeout(() => calcRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
  };

  return (
    <PageShell wide>
      <PageHeader title="Analytics" sub="Live funding on Solana perp DEXes, what it costs to capture, and the vault's on-chain record." />

      {!m ? (market.error ? <Card><ErrorState text={market.error} onRetry={market.reload} /></Card> : <Skeleton className="h-24 rounded-3xl" />) : (
        <StatRow cols={4}>
          <StatCell label="Best net APR" value={best ? signedPct(best.netAprPct, 1) : "None"} hint={best ? `${best.asset} on ${best.short.venue.name}` : undefined} />
          <StatCell label="Tokens scanned" value={m.stats.tokens.toLocaleString()} hint={`${m.stats.markets} markets on ${m.venues.length} DEXes`} />
          <StatCell label="Avg funding APR" value={signedPct(m.stats.oiWeightedAprPct, 1)} hint="Weighted by open interest" />
          <StatCell label="Perp open interest" value={compactUsd(m.stats.openInterestUsd)} hint="Solana perp DEXes" />
        </StatRow>
      )}

      {m && <Venues m={m} />}
      <Monitor m={m} loading={market.loading} onOpen={setOpen} />
      <div ref={calcRef} className="scroll-mt-28"><Calculator m={m} selected={modelId} onSelect={setModelId} /></div>
      <VaultSection />
      {m && <Method m={m} />}
      {m && <OpportunityDialog m={m} opp={open} onClose={() => setOpen(null)} onModel={model} />}
    </PageShell>
  );
}

function Monitor({ m, loading, onOpen }: { m: Market | null; loading: boolean; onOpen: (o: Opp) => void }) {
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"All pairs" | "Passing">("All pairs");
  const [kind, setKind] = useState<"All" | "Crypto" | "Stocks" | "Other">("All");
  const [limit, setLimit] = useState(PAGE);
  const rows = useMemo(() => {
    const s = q.trim().toUpperCase();
    // one row per token: its best route. Other routes show in the detail popup and the calculator.
    const seen = new Set<string>();
    const best = (m?.opportunities ?? []).filter((o) => (seen.has(o.asset) ? false : (seen.add(o.asset), true)));
    const k = (a: string) => m?.tokens[a]?.kind ?? "crypto";
    return best.filter((o) => (kind === "All" || (kind === "Crypto" ? k(o.asset) === "crypto" : kind === "Stocks" ? ["stock", "index"].includes(k(o.asset)) : ["fx", "commodity"].includes(k(o.asset)))) &&
      (only === "All pairs" || o.tradable) && (!s || o.asset.includes(s) || (m?.tokens[o.asset]?.name ?? "").toUpperCase().includes(s)));
  }, [m, q, only, kind]);
  useEffect(() => setLimit(PAGE), [q, only, kind]);
  const venueImg = (key: string) => m?.venues.find((v) => v.key === key)?.image ?? null;

  return (
    <>
      <SectionTitle right={m && <span className="text-xs text-muted num">{loading ? "Refreshing" : `Updated ${timeAgo(m.updatedAt)}`}</span>}>Live market monitor</SectionTitle>
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <label className="flex-1 h-12 px-4 rounded-full border border-borderLine bg-panel flex items-center gap-2 focus-within:border-accent/60">
          <Search className="w-4 h-4 text-muted shrink-0" aria-hidden />
          <span className="sr-only">Search tokens</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a token" className="w-full bg-transparent outline-none text-sm placeholder:text-muted/60" />
        </label>
        <div className="flex gap-2 overflow-x-auto">
          <Toggle label="Asset class" value={kind} options={["All", "Crypto", "Stocks", "Other"] as const} onChange={setKind} />
          <Toggle label="Filter" value={only} options={["All pairs", "Passing"] as const} onChange={setOnly} />
        </div>
      </div>

      <Card className="overflow-hidden">
        {!m ? <div className="p-5 space-y-3">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}</div>
          : rows.length === 0 ? <Empty title={q ? "No token matches" : only === "Passing" ? "No pair covers its costs right now" : "No Solana markets loaded"} body={q ? "Try another symbol." : only === "Passing" ? "Every pair below is still listed under All pairs with the check that blocks it. Funding changes every hour." : "CoinGecko returned no markets from Solana perp DEXes. Try again shortly."} />
          : (
            <>
              <div className="hidden md:grid grid-cols-[1.4fr_1.2fr_1.2fr_0.8fr_0.8fr_20px] gap-4 px-5 py-3 text-xs text-muted border-b border-borderLine">
                <span>Token</span><span>Short</span><span>Long</span><span className="text-right">Spread APR</span><span className="text-right">Net APR</span><span />
              </div>
              {rows.slice(0, limit).map((o) => {
                const tok = m.tokens[o.asset];
                return (
                  <button key={o.id} onClick={() => onOpen(o)} className="w-full text-left grid grid-cols-[1fr_auto_20px] md:grid-cols-[1.4fr_1.2fr_1.2fr_0.8fr_0.8fr_20px] items-center gap-4 px-5 py-3.5 border-b last:border-b-0 border-borderLine hover:bg-white/[0.03] transition-colors">
                    <span className="flex items-center gap-3 min-w-0">
                      <TokenLogo src={tok?.image} label={o.asset} kind={tok?.kind} size={30} />
                      <span className="min-w-0">
                        <span className="block font-semibold">{o.asset}</span>
                        <span className="block text-xs text-muted truncate md:hidden">{o.short.venue.name} · {o.long ? o.long.venue.name : `${o.spot?.dex} spot`}</span>
                        <span className="hidden md:block text-xs text-muted truncate">{tok?.name ?? o.asset}{tok?.spotLabel ? ` · ${tok.spotLabel} on Solana` : ""}</span>
                      </span>
                    </span>
                    <span className="hidden md:flex items-center gap-2 min-w-0 text-sm">
                      <TokenLogo src={venueImg(o.short.venue.key)} label={o.short.venue.name} size={20} />
                      <span className="truncate">{o.short.venue.name}</span>
                      <span className="text-muted num">{signedPct(o.short.aprPct, 1)}</span>
                    </span>
                    <span className="hidden md:flex items-center gap-2 min-w-0 text-sm">
                      {o.long ? (<><TokenLogo src={venueImg(o.long.venue.key)} label={o.long.venue.name} size={20} /><span className="truncate">{o.long.venue.name}</span><span className="text-muted num">{signedPct(o.long.aprPct, 1)}</span></>)
                        : (<><TokenLogo src={tok?.image} label={o.asset} kind={tok?.kind} size={20} /><span className="truncate">Spot on {o.spot?.dex}</span></>)}
                    </span>
                    <span className="hidden md:block text-right text-sm num">{signedPct(o.grossAprPct, 1)}</span>
                    <span className="text-right">
                      <span className={`block font-semibold num ${o.tradable ? "" : "text-muted"}`}>{signedPct(o.netAprPct, 1)}</span>
                      <span className="block text-[11px] text-muted">{!o.tradable ? "blocked" : o.verified ? "passes" : "watch only"}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-muted" aria-hidden />
                  </button>
                );
              })}
            </>
          )}
      </Card>
      {m && rows.length > limit && (
        <div className="mt-4 flex justify-center"><button onClick={() => setLimit(rows.length)} className="h-11 px-5 rounded-full border border-borderLine text-sm font-semibold hover:bg-white/5">Show all {rows.length}</button></div>
      )}
      <CoinGeckoCredit onchain className="mt-3 text-center" />
    </>
  );
}

function Venues({ m }: { m: Market }) {
  return (
    <>
      <SectionTitle>Where Janus trades</SectionTitle>
      <div className="grid sm:grid-cols-2 gap-3">
        <Card className="p-5">
          <div className="text-sm text-muted">Short leg: Solana perp DEXes</div>
          <div className="mt-3 space-y-3">
            {m.venues.map((v) => (
              <div key={v.key} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2.5 font-semibold"><TokenLogo src={v.image} label={v.name} size={26} />{v.name}</span>
                <span className="text-xs text-muted num text-right">{v.markets} markets · {compactUsd(v.openInterestUsd)} OI{v.verified ? "" : " · watch only"}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card className="p-5">
          <div className="text-sm text-muted">Long leg: Solana spot DEXes via Jupiter</div>
          <div className="mt-3 font-heading font-bold text-2xl num">{m.stats.spotDexes || "All"} DEXes</div>
          <p className="mt-1 text-xs text-muted leading-relaxed">{m.spotDexes.slice(0, 8).join(", ")}{m.spotDexes.length > 8 ? ` and ${m.spotDexes.length - 8} more` : ""}. Janus picks each token&apos;s deepest USDC or USDT pool across all of them.</p>
        </Card>
      </div>
    </>
  );
}

const SIZES = [1_000, 10_000, 50_000, 250_000];

function Calculator({ m, selected, onSelect }: { m: Market | null; selected: string | null; onSelect: (id: string) => void }) {
  const [size, setSize] = useState(10_000);
  const [days, setDays] = useState(14);
  const list = m?.opportunities ?? [];
  const o = list.find((x) => x.id === selected) ?? list.find((x) => x.tradable) ?? list[0];
  const p = o ? projectPosition(o, size, days * 24) : null;
  const tok = o ? m?.tokens[o.asset] : null;

  return (
    <>
      <SectionTitle>Position calculator</SectionTitle>
      <Card className="p-5 sm:p-6">
        {!m || !o || !p ? <Skeleton className="h-48" /> : (
          <div className="grid lg:grid-cols-[1fr_1.1fr] gap-6 lg:gap-10">
            <div className="space-y-5">
              <label className="block">
                <span className="text-sm text-muted">Pair</span>
                <span className="mt-2 relative flex items-center h-12 rounded-2xl bg-background border border-borderLine focus-within:border-accent/60">
                  <span className="pl-3"><TokenLogo src={tok?.image} label={o.asset} kind={tok?.kind} size={24} /></span>
                  <select value={o.id} onChange={(e) => onSelect(e.target.value)} className="appearance-none w-full h-full bg-transparent pl-2 pr-9 outline-none text-sm font-semibold cursor-pointer">
                    {list.map((x) => <option key={x.id} value={x.id} className="bg-panel">{x.asset}: short {x.short.venue.name}, long {x.long ? x.long.venue.name : `${x.spot?.dex} spot`}</option>)}
                  </select>
                  <ChevronDown className="w-4 h-4 absolute right-3 text-muted pointer-events-none" />
                </span>
              </label>
              <div>
                <span className="text-sm text-muted">Size per leg</span>
                <label className="mt-2 flex items-center h-12 px-4 rounded-2xl bg-background border border-borderLine focus-within:border-accent/60">
                  <span className="text-muted mr-1">$</span>
                  <input type="number" inputMode="decimal" min={0} value={size} onChange={(e) => setSize(Math.max(0, Number(e.target.value) || 0))} aria-label="Size per leg in USD" className="w-full bg-transparent outline-none font-semibold num" />
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {SIZES.map((s) => <button key={s} onClick={() => setSize(s)} className={`h-9 px-3 rounded-full border text-xs font-semibold ${s === size ? "border-white/30 bg-white/10" : "border-borderLine text-muted hover:text-foreground"}`}>{compactUsd(s)}</button>)}
                </div>
              </div>
              <label className="block">
                <span className="flex justify-between text-sm"><span className="text-muted">Hold for</span><span className="font-semibold num">{days} day{days > 1 ? "s" : ""}</span></span>
                <input type="range" min={1} max={60} value={days} onChange={(e) => setDays(Number(e.target.value))} className="mt-3 w-full accent-[rgb(var(--theme-accent))] h-6" aria-label="Holding period in days" />
              </label>
            </div>

            <div>
              <div className="rounded-2xl bg-background border border-borderLine p-5 text-center">
                <div className={`font-heading font-extrabold text-4xl num ${p.net >= 0 ? "" : "text-muted"}`}>{p.net >= 0 ? "" : "-"}{usd(Math.abs(p.net))}</div>
                <div className="text-sm text-muted mt-1 num">Net after {days} days · {signedPct(p.netAprPct, 1)} APR</div>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-x-6 text-sm">
                <KV k="Funding earned" v={usd(p.funding)} />
                <KV k="Trading costs" v={`-${usd(p.costs)}`} />
                <KV k="Funding per day" v={usd(p.perDay)} />
                <KV k="Breakeven" v={hours(Number.isFinite(p.breakevenHours) ? p.breakevenHours : null)} />
              </dl>
              <p className="mt-4 text-xs text-muted">Projects today&apos;s {o.asset} funding forward. Rates reset every settlement and can turn negative.</p>
            </div>
          </div>
        )}
      </Card>
    </>
  );
}

const KV = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between gap-3 py-2.5 border-b border-borderLine"><dt className="text-muted">{k}</dt><dd className="font-medium num text-right">{v}</dd></div>
);

function VaultSection() {
  const p = useProtocol();
  const [sym, setSym] = useState<"USDC" | "USDT">("USDC");
  const keeper = useJson<{ keeper: string; sol: number; next: { pick?: { route: string; netAprPct: number } | null; notes?: string[] } }>("/api/keeper/status", 60_000);
  const v = p.data?.vaults.find((x) => x.symbol === sym);
  const next = keeper.data?.next;
  return (
    <>
      <SectionTitle right={<Toggle label="Vault" value={sym} options={["USDC", "USDT"] as const} onChange={setSym} />}>Vault</SectionTitle>
      <Card className="p-5">
        {!p.data ? (p.error ? <ErrorState text={p.error} onRetry={p.reload} /> : <Skeleton className="h-56" />) : !v ? <Empty title="Vault not found on this cluster" /> : (
          <>
            {v.history.length > 1 ? <AreaChart data={v.history} format={(x) => `${amount(x)} ${sym}`} /> : <Empty title="No history yet" body="TVL history builds from deposits and harvests." />}
            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
              <Mini v={v.sharePrice.toFixed(6)} l={`${v.share} price`} />
              <Mini v={v.apyWindowDays ? pct(v.apyPct) : "None yet"} l="Trailing APY" />
              <Mini v={usd(v.totalYield)} l="Yield paid" />
              <Mini v={v.lastHarvest ? timeAgo(v.lastHarvest) : "Never"} l="Last harvest" />
            </div>
          </>
        )}
      </Card>
      {keeper.data && (
        <p className="mt-3 text-center text-sm text-muted">
          {next?.pick ? <>Keeper&apos;s next trade: <span className="text-foreground font-medium">{next.pick.route}</span> at {pct(next.pick.netAprPct, 1)} net APR.</> : next?.notes?.[0] ?? "Keeper is idle."}
        </p>
      )}
    </>
  );
}

const Mini = ({ v, l }: { v: string; l: string }) => (
  <div><div className="font-heading font-bold num">{v}</div><div className="text-xs text-muted mt-1">{l}</div></div>
);

function Method({ m }: { m: Market }) {
  return (
    <details className="mt-12 rounded-3xl border border-borderLine bg-panel p-5 group">
      <summary className="cursor-pointer list-none flex items-center justify-between font-heading font-bold min-h-11">How these numbers are built <ChevronDown className="w-4 h-4 text-muted transition-transform group-open:rotate-180" /></summary>
      <div className="mt-3 space-y-3 text-sm text-muted leading-relaxed">
        <p>Both legs live on Solana. The short leg is a perpetual on a Solana perp DEX. The long leg is the same token bought through Jupiter from Solana DEX pools, or a long perp on another Solana perp DEX.</p>
        <p>Funding comes from the CoinGecko derivatives feed as a percent per settlement. Each rate is divided by its venue&apos;s settlement interval to get percent per hour, then multiplied by 8,760 for APR.</p>
        <p>Costs are a full round trip: the taker fee to open and close each perp, its bid-ask spread, the pool fee on both swaps and a constant-product price impact estimate against the token&apos;s deepest Solana pools. Net APR spreads those costs over a {Math.round(m.assumptions.holdHours / 24)}-day hold.</p>
        <p>A pair is blocked if a perp leg has under {compactUsd(m.assumptions.minOpenInterest)} open interest, if costs take longer than the hold to earn back, or if spot impact is above 1%. Drift is excluded since its April 2026 exploit, and Jupiter Perps has no funding rate.</p>
        <div className="space-y-2 pt-1">
          {m.venues.map((v) => (
            <div key={v.key} className="flex items-center justify-between gap-4 rounded-2xl border border-borderLine px-4 py-3">
              <span className="flex items-center gap-2 text-foreground"><TokenLogo src={v.image} label={v.name} size={22} />{v.name}</span>
              <span className="text-xs num text-right">{v.markets} markets · every {v.intervalH}h · {v.takerPct}% taker{v.verified ? "" : " · not traded yet"}</span>
            </div>
          ))}
        </div>
      </div>
      <CoinGeckoCredit onchain className="mt-4" />
    </details>
  );
}
