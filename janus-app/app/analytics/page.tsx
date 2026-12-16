"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, ChevronRight, Search } from "lucide-react";
import AreaChart from "@/components/ui/AreaChart";
import CoinGeckoCredit from "@/components/CoinGeckoCredit";
import TokenLogo from "@/components/TokenLogo";
import OpportunityDialog from "@/components/OpportunityDialog";
import PairPicker from "@/components/PairPicker";
import * as Slider from "@radix-ui/react-slider";
import { Card, Empty, ErrorState, PageHeader, PageShell, SectionTitle, Skeleton, StatCell, StatRow, Toggle } from "@/components/ui/kit";
import { useJson, useMarket, useNow, useProtocol, type Market } from "@/lib/hooks";
import { projectPosition } from "@/lib/funding";
import { amount, compactUsd, hours, pct, price, signedPct, timeAgo, usd } from "@/lib/format";

type Opp = Market["opportunities"][number];
const TOP = 20;

export default function AnalyticsPage() {
  const market = useMarket();
  const m = market.data;
  const [open, setOpen] = useState<Opp | null>(null);
  const [modelId, setModelId] = useState<string | null>(null);
  const calcRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const best = m?.opportunities.find((o) => o.tradable && o.verified) ?? m?.opportunities.find((o) => o.tradable);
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
          <StatCell label="Best tradable net APR" value={best ? signedPct(best.netAprPct, 1) : "None"} hint={best ? `${best.asset}: short ${best.short.venue.name}, long ${best.long ? best.long.venue.name : "spot"}` : "Nothing passes right now"} />
          <StatCell label="Tokens scanned" value={m.stats.tokens.toLocaleString()} hint={`${m.stats.markets} markets on ${m.venues.length} DEXes`} />
          <StatCell label="Avg funding APR" value={signedPct(m.stats.oiWeightedAprPct, 1)} hint="Weighted by open interest" />
          <StatCell label="Perp open interest" value={compactUsd(m.stats.openInterestUsd)} hint="Solana perp DEXes" />
        </StatRow>
      )}

      {m && <Venues m={m} />}
      <Monitor m={m} loading={market.loading} onOpen={(o, el) => { openerRef.current = el; setOpen(o); }} />
      <div ref={calcRef} className="scroll-mt-28"><Calculator m={m} selected={modelId} onSelect={setModelId} /></div>
      <VaultSection />
      {m && <Method m={m} />}
      {m && <OpportunityDialog m={m} opp={open} onClose={() => setOpen(null)} onModel={model} returnTo={openerRef} />}
    </PageShell>
  );
}

/** One short line on why a pair is not traded: the first blocking check, or the unverified venue. */
const why = (o: Opp) => (!o.tradable ? o.flags.find((f) => f.level === "block")?.text ?? "Fails a risk check" : !o.verified ? "Watch only: venue interval and fees not yet verified" : null);

function Monitor({ m, loading, onOpen }: { m: Market | null; loading: boolean; onOpen: (o: Opp, opener: HTMLElement) => void }) {
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"All pairs" | "Passing">("All pairs");
  const [kind, setKind] = useState<"All" | "Crypto" | "Stocks" | "Other">("All");
  const [all, setAll] = useState(false);
  const now = useNow(1000);
  const rows = useMemo(() => {
    const s = q.trim().toUpperCase();
    // one row per token: its best route. Other routes show in the detail popup and the calculator.
    const seen = new Set<string>();
    const best = (m?.opportunities ?? []).filter((o) => (seen.has(o.asset) ? false : (seen.add(o.asset), true)));
    const k = (a: string) => m?.tokens[a]?.kind ?? "crypto";
    return best.filter((o) => (kind === "All" || (kind === "Crypto" ? k(o.asset) === "crypto" : kind === "Stocks" ? ["stock", "index"].includes(k(o.asset)) : ["fx", "commodity"].includes(k(o.asset)))) &&
      (only === "All pairs" || o.tradable) && (!s || o.asset.includes(s) || (m?.tokens[o.asset]?.name ?? "").toUpperCase().includes(s)));
  }, [m, q, only, kind]);
  useEffect(() => setAll(false), [q, only, kind]);
  const venueImg = (key: string) => m?.venues.find((v) => v.key === key)?.image ?? null;

  return (
    <>
      <SectionTitle right={m && (
        <span className="inline-flex items-center gap-2 text-xs text-muted num" aria-live="polite">
          <span className="live-dot w-2 h-2 rounded-full bg-emerald-400" aria-hidden />
          {loading ? "Refreshing" : now - m.updatedAt < 60_000 ? `Live · updated ${Math.max(0, Math.round((now - m.updatedAt) / 1000))}s ago` : `Updated ${timeAgo(m.updatedAt)}`}
        </span>
      )}>Live market monitor</SectionTitle>
      <p className="-mt-2 mb-4 text-sm text-muted">Top {TOP} tokens by net APR after costs.</p>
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
              {rows.slice(0, all ? rows.length : TOP).map((o, i) => {
                const tok = m.tokens[o.asset];
                return (
                  <button key={o.id} onClick={(e) => onOpen(o, e.currentTarget)} className="w-full text-left grid grid-cols-[1fr_auto_20px] md:grid-cols-[1.4fr_1.2fr_1.2fr_0.8fr_0.8fr_20px] items-center gap-4 px-5 py-3.5 border-b last:border-b-0 border-borderLine hover:bg-white/[0.03] transition-colors">
                    <span className="flex items-center gap-3 min-w-0">
                      <span className="w-5 shrink-0 text-xs text-muted num text-right">{i + 1}</span>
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
                      <span className="block text-[11px] text-muted" title={why(o) ?? "Passes every check; the keeper can trade it"}>{!o.tradable ? "blocked" : o.verified ? "passes" : "watch only"}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-muted" aria-hidden />
                  </button>
                );
              })}
            </>
          )}
      </Card>
      {m && rows.length > TOP && (
        <div className="mt-4 flex justify-center"><button onClick={() => setAll((v) => !v)} className="h-11 px-5 rounded-full border border-borderLine text-sm font-semibold hover:bg-white/5">{all ? `Show top ${TOP}` : `Show all ${rows.length}`}</button></div>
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
const HOLDS = [1, 7, 14, 30, 60];

function Calculator({ m, selected, onSelect }: { m: Market | null; selected: string | null; onSelect: (id: string) => void }) {
  const [size, setSize] = useState(10_000);
  const [days, setDays] = useState(14);
  const list = m?.opportunities ?? [];
  const o = list.find((x) => x.id === selected) ?? list.find((x) => x.tradable) ?? list[0];
  const p = o ? projectPosition(o, size, days * 24) : null;
  const late = p && Number.isFinite(p.breakevenHours) && p.breakevenHours > days * 24;

  return (
    <>
      <SectionTitle>Position calculator</SectionTitle>
      <Card className="p-5 sm:p-6">
        {!m || !o || !p ? <Skeleton className="h-48" /> : (
          <div className="grid lg:grid-cols-[1fr_1.1fr] gap-6 lg:gap-10">
            <div className="space-y-6">
              <div>
                <span id="pair-label" className="text-sm text-muted">Pair</span>
                <PairPicker m={m} value={o} onChange={onSelect} />
              </div>
              <div>
                <span className="text-sm text-muted">Size per leg</span>
                <label className="mt-2 flex items-center h-12 px-4 rounded-2xl bg-background border border-borderLine focus-within:border-accent/60">
                  <span className="text-muted mr-1">$</span>
                  <input type="number" inputMode="decimal" min={0} step={100} value={size || ""} placeholder="0" onChange={(e) => setSize(Math.max(0, Math.min(1e9, Number(e.target.value) || 0)))} aria-label="Size per leg in USD" className="w-full bg-transparent outline-none font-semibold num" />
                </label>
                <div className="mt-2 grid grid-cols-4 gap-2">
                  {SIZES.map((s) => <button key={s} onClick={() => setSize(s)} aria-pressed={s === size} className={`h-10 rounded-full border text-xs font-semibold num transition-colors ${s === size ? "border-white/30 bg-white/10 text-foreground" : "border-borderLine text-muted hover:text-foreground"}`}>{compactUsd(s)}</button>)}
                </div>
              </div>
              <div>
                <div className="flex items-baseline justify-between">
                  <span className="text-sm text-muted">Hold for</span>
                  <span className="font-heading font-bold text-lg num">{days} {days === 1 ? "day" : "days"}</span>
                </div>
                <Slider.Root value={[days]} min={1} max={60} step={1} onValueChange={([v]) => setDays(v)} aria-label="Holding period in days" className="relative mt-4 flex h-6 w-full touch-none select-none items-center">
                  <Slider.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-white/10">
                    <Slider.Range className="absolute h-full rounded-full bg-accent" />
                  </Slider.Track>
                  <Slider.Thumb aria-label="Holding period in days" className="block h-6 w-6 rounded-full border-2 border-accent bg-white shadow-lg outline-none transition-transform hover:scale-110 focus-visible:ring-4 focus-visible:ring-accent/40" />
                </Slider.Root>
                <div className="mt-3 grid grid-cols-5 gap-2">
                  {HOLDS.map((d) => <button key={d} onClick={() => setDays(d)} aria-pressed={d === days} className={`h-10 rounded-full border text-xs font-semibold num transition-colors ${d === days ? "border-white/30 bg-white/10 text-foreground" : "border-borderLine text-muted hover:text-foreground"}`}>{d}d</button>)}
                </div>
              </div>
            </div>

            <div>
              <div className="rounded-2xl bg-background border border-borderLine p-5 text-center">
                <div className={`font-heading font-extrabold text-4xl num ${p.net >= 0 ? "" : "text-muted"}`}>{p.net >= 0 ? "" : "-"}{usd(Math.abs(p.net))}</div>
                <div className="text-sm text-muted mt-1 num">Net after {days} {days === 1 ? "day" : "days"} · {signedPct(p.netAprPct, 1)} APR on size</div>
              </div>
              <dl className="mt-4 grid sm:grid-cols-2 gap-x-6 text-sm">
                <KV k="Funding earned" v={usd(p.funding)} />
                <KV k="Funding per day" v={usd(p.perDay)} />
                <KV k="Round-trip costs" v={`-${usd(p.costs)}`} />
                <KV k="Costs as % of size" v={pct(p.costPct, 3)} />
                {o.type === "spot-perp" && <KV k="Spot price impact" v={pct(p.impactPct, 3)} />}
                <KV k="Breakeven" v={hours(Number.isFinite(p.breakevenHours) ? p.breakevenHours : null)} />
                <KV k="Funding APR" v={signedPct(o.grossAprPct, 2)} />
                <KV k="Size vs open interest" v={pct(p.oiShare * 100, 2)} />
              </dl>
              {(late || p.oiShare > m.assumptions.maxOiShare || !o.tradable) && (
                <p className="mt-4 text-xs text-foreground/80">
                  {!o.tradable ? "The scanner blocks this pair: " + (o.flags.find((f) => f.level === "block")?.text ?? "it fails a risk check") + ". " : ""}
                  {late ? "Costs take longer than this hold to earn back. " : ""}
                  {p.oiShare > m.assumptions.maxOiShare ? `This size is over ${m.assumptions.maxOiShare * 100}% of the venue's open interest, so fills will be worse than shown.` : ""}
                </p>
              )}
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
  const keeper = useJson<{ keeper: string; sol: number; next: { pick?: { route: string; netAprPct: number } | null; notes?: string[]; hedge?: HedgeView } }>("/api/keeper/status", 300_000);
  const hedge = keeper.data?.next.hedge;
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
      {hedge?.enabled && <HedgeCard h={hedge} route={hedge.target?.route ?? next?.pick?.route} />}
    </>
  );
}

interface HedgeView {
  enabled: boolean; network: string; app: string; account: string | null; note?: string;
  target: { symbol: string; side: "bid" | "ask"; usd: number; deployedUsd: number; route?: string } | null;
  positions: { symbol: string; side: "bid" | "ask"; amount: string; entry_price: string; funding: string; mark?: number; usd?: number; upnl?: number }[];
}

/** The keeper's real perp leg on Pacifica, read from Pacifica's API, next to the capital the vault says is deployed. */
function HedgeCard({ h, route }: { h: HedgeView; route?: string }) {
  const p = h.positions[0];
  const signed = (n: number, d = 2) => `${n >= 0 ? "+" : "-"}${usd(Math.abs(n), d)}`;
  return (
    <Card className="mt-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-heading font-bold">Live hedge on Pacifica {h.network}</div>
          {route && <div className="text-xs text-muted mt-0.5">The keeper&apos;s real Pacifica position for {route}</div>}
        </div>
        <a href={h.app} target="_blank" rel="noreferrer" className="h-10 px-4 rounded-full border border-borderLine text-xs font-semibold inline-flex items-center gap-1 hover:bg-white/5">Open Pacifica <ArrowUpRight className="w-3.5 h-3.5" /></a>
      </div>
      {p && h.note && <p className="mt-2 text-xs text-muted">{h.note}</p>}
      {!p ? <p className="mt-3 text-sm text-muted">{h.note ?? "No open position. The keeper opens the pick's Pacifica leg on its next cycle."}</p> : (
        <dl className="mt-3 grid sm:grid-cols-2 gap-x-6 text-sm">
          <KV k="Position" v={`${p.side === "ask" ? "Short" : "Long"} ${p.amount} ${p.symbol}`} />
          <KV k="Entry / mark" v={`${price(Number(p.entry_price))} / ${p.mark ? price(p.mark) : "n/a"}`} />
          <KV k="Size held" v={p.usd !== undefined ? usd(p.usd) : "n/a"} />
          <KV k="Vault capital it covers" v={h.target ? usd(h.target.deployedUsd) : "n/a"} />
          <KV k="Unrealised PnL" v={p.upnl !== undefined ? signed(p.upnl) : "n/a"} />
          <KV k="Funding (Pacifica)" v={`${Number(p.funding).toFixed(4)} USDC`} />
        </dl>
      )}
    </Card>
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
        <p>Both legs live on Solana. The short leg is a perpetual on a Solana perp DEX. The long leg is the same token from Solana DEX pools (routed through Jupiter on mainnet, paper-traded on devnet), or a long perp on another Solana perp DEX.</p>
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
