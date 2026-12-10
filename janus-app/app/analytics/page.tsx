"use client";

import React, { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import AreaChart from "@/components/ui/AreaChart";
import CoinGeckoCredit from "@/components/CoinGeckoCredit";
import { Card, Empty, ErrorState, PageHeader, PageShell, SectionTitle, Segmented, Skeleton, StatCell, StatRow, TabPanel, Toggle } from "@/components/ui/kit";
import { useJson, useMarket, useProtocol, type Market } from "@/lib/hooks";
import { amount, compactUsd, hours, pct, signedPct, timeAgo, usd } from "@/lib/format";
import { ASSETS_TRACKED, type TrackedAsset } from "@/lib/funding";

type Opp = Market["opportunities"][number];
type Q = Market["quotes"][number];

const HOLDS = [{ v: 24, l: "1 day" }, { v: 72, l: "3 days" }, { v: 168, l: "7 days" }, { v: 336, l: "14 days" }, { v: 720, l: "30 days" }];
const SIZES = [5_000, 25_000, 100_000, 500_000];

export default function AnalyticsPage() {
  const [tab, setTab] = useState("opportunities");
  const [size, setSize] = useState(25_000);
  const [hold, setHold] = useState(168);
  const market = useMarket(size, hold);

  return (
    <PageShell wide>
      <PageHeader title="Analytics" sub="Live funding across venues, the cost of capturing it, and the vault's on-chain record." />
      <Segmented value={tab} onValueChange={setTab} items={[{ value: "opportunities", label: "Opportunities" }, { value: "rates", label: "Funding rates" }, { value: "vault", label: "Vault" }]}>
        <TabPanel value="opportunities">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mb-6">
            <Select label="Size per leg" value={size} onChange={setSize} options={SIZES.map((s) => ({ v: s, l: compactUsd(s) }))} />
            <Select label="Hold for" value={hold} onChange={setHold} options={HOLDS} />
          </div>
          <Opportunities m={market.data} error={market.error} loading={market.loading} reload={market.reload} />
        </TabPanel>
        <TabPanel value="rates"><Rates m={market.data} error={market.error} reload={market.reload} /></TabPanel>
        <TabPanel value="vault"><VaultTab /></TabPanel>
      </Segmented>
    </PageShell>
  );
}

function Select<T extends number>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { v: T; l: string }[] }) {
  return (
    <label className="h-12 pl-4 pr-2 rounded-full border border-borderLine bg-panel inline-flex items-center gap-2 text-sm">
      <span className="text-muted">{label}</span>
      <span className="relative">
        <select value={value} onChange={(e) => onChange(Number(e.target.value) as T)} className="appearance-none bg-transparent font-semibold pr-7 pl-1 h-10 outline-none cursor-pointer">
          {options.map((o) => <option key={o.v} value={o.v} className="bg-panel">{o.l}</option>)}
        </select>
        <ChevronDown className="w-4 h-4 absolute right-1 top-1/2 -translate-y-1/2 pointer-events-none text-muted" />
      </span>
    </label>
  );
}

const legName = (o: Opp) => (o.long ? `Long ${o.long.venue.name}` : `Long ${o.spotLabel ?? "spot on Solana"}`);

function Opportunities({ m, error, loading, reload }: { m: Market | null; error: string | null; loading: boolean; reload: () => void }) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (!m) return error ? <Card><ErrorState text={error} onRetry={reload} /></Card> : <div className="space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-3xl" />)}</div>;
  const list = m.opportunities;
  const tradable = list.filter((o) => o.tradable).length;
  return (
    <>
      <p className="text-center text-sm text-muted mb-5">{tradable} of {list.length} pairs clear every risk check after costs. {loading ? "Refreshing…" : `Updated ${timeAgo(m.updatedAt)}.`}</p>
      {!list.length ? <Card><Empty title="No pairs right now" body="No asset has two venues with enough open interest. Try again shortly." /></Card> : (
        <div className="space-y-3">
          {list.map((o) => {
            const open = openId === o.id;
            return (
              <Card key={o.id} className="overflow-hidden">
                <button onClick={() => setOpenId(open ? null : o.id)} aria-expanded={open} className="w-full text-left p-4 sm:p-5 flex items-center gap-4 hover:bg-white/[0.02] transition-colors">
                  <div className="w-14 shrink-0 font-heading font-bold text-lg">{o.asset}</div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate">Short {o.short.venue.name} · {legName(o)}</div>
                    <div className="text-xs text-muted mt-0.5">{o.type === "perp-perp" ? "Perp vs perp" : "Spot vs perp"} · breakeven {hours(o.breakevenHours)}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`font-heading font-bold num ${o.tradable ? "text-foreground" : "text-muted"}`}>{signedPct(o.netAprPct, 1)}</div>
                    <div className="text-xs text-muted num">net APR</div>
                  </div>
                  <ChevronDown className={`w-4 h-4 text-muted shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
                </button>
                {open && (
                  <div className="px-4 sm:px-5 pb-5 grid md:grid-cols-2 gap-x-8 gap-y-4 border-t border-borderLine pt-4">
                    <dl className="text-sm space-y-2">
                      <KV k="Gross spread" v={`${pct(o.grossAprPct, 2)} APR (${(o.grossHourlyPct * 8).toFixed(4)}% per 8h)`} />
                      <KV k={`Short ${o.short.venue.name}`} v={`${signedPct(o.short.ratePct, 4)} every ${o.short.venue.intervalH}h`} />
                      {o.long && <KV k={`Long ${o.long.venue.name}`} v={`${signedPct(o.long.ratePct, 4)} every ${o.long.venue.intervalH}h`} />}
                      {o.costBreakdown.map((c) => <KV key={c.label} k={c.label} v={`${c.pct.toFixed(3)}%`} />)}
                      <KV k="Net over the hold" v={`${o.netUsd >= 0 ? "" : "-"}${usd(Math.abs(o.netUsd))} on ${compactUsd(m.assumptions.notional)}`} strong />
                      <KV k={o.long ? "Entry price gap" : "Perp basis to index"} v={signedPct(o.entryGapPct, 3)} />
                    </dl>
                    <div>
                      <div className="text-xs text-muted mb-2">Risk checks</div>
                      {o.flags.length ? (
                        <ul className="space-y-2">
                          {o.flags.map((f) => (
                            <li key={f.text} className="flex gap-2 text-sm">
                              <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${f.level === "block" ? "bg-error" : f.level === "warn" ? "bg-warning" : "bg-white/30"}`} aria-hidden />
                              <span><span className="sr-only">{f.level}: </span>{f.text}</span>
                            </li>
                          ))}
                        </ul>
                      ) : <p className="text-sm">All checks pass.</p>}
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
      <Assumptions m={m} />
    </>
  );
}

const KV = ({ k, v, strong }: { k: string; v: string; strong?: boolean }) => (
  <div className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className={`num text-right ${strong ? "font-semibold" : ""}`}>{v}</dd></div>
);

function Assumptions({ m }: { m: Market }) {
  return (
    <details className="mt-8 rounded-3xl border border-borderLine bg-panel p-5 group">
      <summary className="cursor-pointer list-none flex items-center justify-between font-heading font-bold min-h-11">How these numbers are built <ChevronDown className="w-4 h-4 text-muted transition-transform group-open:rotate-180" /></summary>
      <div className="mt-3 space-y-3 text-sm text-muted leading-relaxed">
        <p>Funding comes from the CoinGecko derivatives feed as a percent per settlement. Each venue settles on its own clock, so every rate is divided by that venue&apos;s interval before anything is compared, then multiplied by 8,760 hours for APR.</p>
        <p>Costs are a full round trip: open and close on both legs at the taker fee, plus the bid-ask spread CoinGecko reports. Spot legs add the Solana pool fee and a constant-product price impact estimate against the liquidity CoinGecko tracks, which overstates impact on concentrated pools.</p>
        <p>A pair is blocked if a leg has under {compactUsd(m.assumptions.minOpenInterest)} open interest, if costs take longer than the hold to earn back, or if spot impact is above 1%. Drift is excluded since its April 2026 exploit.</p>
        <div className="overflow-x-auto -mx-1">
          <table className="w-full text-xs num">
            <thead><tr className="text-left"><th className="py-2 px-1 font-medium">Venue</th><th className="px-1 font-medium">Type</th><th className="px-1 font-medium">Settles every</th><th className="px-1 font-medium text-right">Taker fee</th></tr></thead>
            <tbody>{m.venues.map((v) => <tr key={v.key} className="border-t border-borderLine"><td className="py-2 px-1 text-foreground">{v.name}</td><td className="px-1">{v.kind}</td><td className="px-1">{v.intervalH}h</td><td className="px-1 text-right">{v.takerPct}%</td></tr>)}</tbody>
          </table>
        </div>
        <p>Fees are base-tier taker rates and can be lower with volume. Intervals are each venue&apos;s documented default; a few markets settle more often during volatile periods.</p>
      </div>
      <CoinGeckoCredit onchain className="mt-4" />
    </details>
  );
}

function Rates({ m, error, reload }: { m: Market | null; error: string | null; reload: () => void }) {
  const [asset, setAsset] = useState<TrackedAsset>("SOL");
  const rows = useMemo(() => (m?.quotes ?? []).filter((q) => q.asset === asset).sort((a, b) => b.hourlyPct - a.hourlyPct), [m, asset]);
  const spot = m?.spot[asset];
  return (
    <>
      <div className="flex flex-wrap justify-center gap-2 mb-6">
        {ASSETS_TRACKED.map((a) => (
          <button key={a} onClick={() => setAsset(a)} aria-pressed={a === asset} className={`h-10 px-4 rounded-full text-sm font-semibold border transition-colors ${a === asset ? "bg-white/10 border-white/20" : "border-borderLine text-muted hover:text-foreground"}`}>{a}</button>
        ))}
      </div>
      {!m ? (error ? <Card><ErrorState text={error} onRetry={reload} /></Card> : <Skeleton className="h-72 rounded-3xl" />) : (
        <>
          <Card className="overflow-x-auto">
            {rows.length === 0 ? <Empty title={`No live ${asset} perps`} body="None of the tracked venues reported this market in the last hour." /> : (
              <table className="w-full text-sm num min-w-[640px]">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="py-3 pl-5 pr-2 font-medium">Venue</th><th className="px-2 font-medium text-right">Rate</th><th className="px-2 font-medium text-right">APR</th>
                    <th className="px-2 font-medium text-right">Open interest</th><th className="px-2 font-medium text-right">24h volume</th><th className="px-2 font-medium text-right">Bid-ask</th><th className="pl-2 pr-5 font-medium text-right">Basis</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((q: Q) => (
                    <tr key={q.venue.key} className="border-t border-borderLine">
                      <td className="py-3.5 pl-5 pr-2"><div className="font-medium">{q.venue.name}</div><div className="text-xs text-muted">{q.symbol} · every {q.venue.intervalH}h</div></td>
                      <td className="px-2 text-right">{signedPct(q.ratePct, 4)}</td>
                      <td className="px-2 text-right font-semibold">{signedPct(q.aprPct, 1)}</td>
                      <td className="px-2 text-right">{compactUsd(q.openInterest)}</td>
                      <td className="px-2 text-right">{compactUsd(q.volume24h)}</td>
                      <td className="px-2 text-right">{q.bidAskPct.toFixed(3)}%</td>
                      <td className="pl-2 pr-5 text-right">{signedPct(q.basisPct, 3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
          <CoinGeckoCredit className="mt-3 text-center" />
          <SectionTitle>Solana spot leg</SectionTitle>
          {spot ? (
            <StatRow cols={4}>
              <StatCell label="Deepest pool" value={spot.poolName.replace(/\s+\d+(\.\d+)?%$/, "")} hint={spot.dex} />
              <StatCell label="Pool liquidity" value={compactUsd(spot.reserveUsd)} />
              <StatCell label="Pool fee" value={`${spot.feePct}%`} hint={spot.feeKnown ? undefined : "Assumed"} />
              <StatCell label="24h volume" value={compactUsd(spot.volume24h)} />
            </StatRow>
          ) : <Card><Empty title="No Solana pool found" body={`CoinGecko returned no pool for ${asset} on Solana right now.`} /></Card>}
          <HedgeRisk asset={asset} />
        </>
      )}
    </>
  );
}

function HedgeRisk({ asset }: { asset: TrackedAsset }) {
  const r = useJson<{ series: { t: number; c: number }[]; risk: { annualVolPct: number; dailyMovePct: number; maxLeverage: number } | null }>(`/api/market/hedge?asset=${asset}`, 0);
  const series = useMemo(() => (r.data?.series ?? []).map((p) => ({ t: p.t, v: p.c })), [r.data]);
  return (
    <>
      <SectionTitle>Hedge risk, 30 days</SectionTitle>
      <Card className="p-5">
        {r.error && !r.data ? <ErrorState text={r.error} onRetry={r.reload} /> : !r.data ? <Skeleton className="h-56" /> : series.length < 2 ? <Empty title="Not enough price history" /> : (
          <>
            <AreaChart data={series} format={(v) => usd(v, v < 1 ? 6 : 2)} />
            {r.data.risk && (
              <div className="mt-5 grid grid-cols-3 gap-2 text-center">
                <div><div className="font-heading font-bold num">{pct(r.data.risk.annualVolPct, 0)}</div><div className="text-xs text-muted mt-1">Annualised volatility</div></div>
                <div><div className="font-heading font-bold num">{pct(r.data.risk.dailyMovePct, 1)}</div><div className="text-xs text-muted mt-1">4-sigma daily move</div></div>
                <div><div className="font-heading font-bold num">{r.data.risk.maxLeverage}x</div><div className="text-xs text-muted mt-1">Max short-leg leverage</div></div>
              </div>
            )}
            <p className="mt-4 text-xs text-muted text-center">The short leg must survive a move like this without liquidation. Leverage is capped so a 4-sigma day uses at most 75% of margin.</p>
          </>
        )}
      </Card>
      <CoinGeckoCredit onchain className="mt-3 text-center" />
    </>
  );
}

function VaultTab() {
  const p = useProtocol();
  const [sym, setSym] = useState<"USDC" | "USDT">("USDC");
  const keeper = useJson<{ keeper: string; sol: number; next: { pick?: { route: string; netAprPct: number } | null; notes?: string[]; actions?: { asset: string; status: string; amount?: number; reason?: string }[] } }>("/api/keeper/status", 60_000);
  if (!p.data) return p.error ? <Card><ErrorState text={p.error} onRetry={p.reload} /></Card> : <Skeleton className="h-72 rounded-3xl" />;
  const v = p.data.vaults.find((x) => x.symbol === sym);
  const next = keeper.data?.next;
  return (
    <>
      <StatRow cols={4}>
        <StatCell label="Total TVL" value={usd(p.data.tvl, 0)} />
        <StatCell label="Yield paid" value={usd(p.data.totalYield)} />
        <StatCell label="Insurance fund" value={usd(p.data.insurance)} />
        <StatCell label="Harvests" value={p.data.harvests.toLocaleString()} />
      </StatRow>
      <div className="flex justify-center mt-8 mb-4"><Toggle label="Vault" value={sym} options={["USDC", "USDT"] as const} onChange={setSym} /></div>
      {v ? (
        <Card className="p-5">
          {v.history.length > 1 ? <AreaChart data={v.history} format={(x) => `${amount(x)} ${sym}`} /> : <Empty title="No history yet" body="TVL history builds from deposits and harvests." />}
          <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
            <div><div className="font-heading font-bold num">{v.sharePrice.toFixed(6)}</div><div className="text-xs text-muted mt-1">{v.share} price</div></div>
            <div><div className="font-heading font-bold num">{v.apyWindowDays ? pct(v.apyPct) : "None yet"}</div><div className="text-xs text-muted mt-1">Trailing APY</div></div>
            <div><div className="font-heading font-bold num">{v.depositors}</div><div className="text-xs text-muted mt-1">Recent depositors</div></div>
            <div><div className="font-heading font-bold num">{v.lastHarvest ? timeAgo(v.lastHarvest) : "Never"}</div><div className="text-xs text-muted mt-1">Last harvest</div></div>
          </div>
        </Card>
      ) : <Card><Empty title="Vault not found on this cluster" /></Card>}

      <SectionTitle>Keeper, next cycle</SectionTitle>
      <Card className="p-5">
        {!keeper.data ? (keeper.error ? <p className="text-sm text-muted">{keeper.error}</p> : <Skeleton className="h-16" />) : (
          <div className="space-y-2 text-sm">
            <p>{next?.pick ? <>Would trade <span className="font-semibold">{next.pick.route}</span> at {pct(next.pick.netAprPct, 1)} net APR.</> : (next?.notes?.[0] ?? "Nothing to do right now.")}</p>
            {next?.actions?.map((x) => <p key={x.asset} className="text-muted num">{x.asset}: {x.status === "would-harvest" ? `would settle ${amount(x.amount ?? 0, 6)} ${x.asset}` : x.reason}</p>)}
            <p className="text-xs text-muted num pt-2">Keeper {keeper.data.keeper.slice(0, 4)}…{keeper.data.keeper.slice(-4)} · {keeper.data.sol.toFixed(3)} SOL for fees</p>
          </div>
        )}
      </Card>
    </>
  );
}
