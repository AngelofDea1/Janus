"use client";

import React, { useMemo } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowUpRight, X } from "lucide-react";
import TokenLogo from "./TokenLogo";
import AreaChart from "./ui/AreaChart";
import CoinGeckoCredit from "./CoinGeckoCredit";
import { Skeleton } from "./ui/kit";
import { useJson, type Market } from "@/lib/hooks";
import { KIND_LABEL } from "@/lib/assets";
import { compactUsd, hours, pct, price, signedPct, usd } from "@/lib/format";

type Opp = Market["opportunities"][number];

/** returnTo: the element that opened the dialog. It opens from a row rather than a Dialog.Trigger, so focus is handed back explicitly. */
export default function OpportunityDialog({ m, opp, onClose, onModel, returnTo }: { m: Market; opp: Opp | null; onClose: () => void; onModel?: (id: string) => void; returnTo?: React.RefObject<HTMLElement | null> }) {
  return (
    <Dialog.Root open={!!opp} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm data-[state=open]:animate-[fade_150ms_ease-out]" />
        <Dialog.Content onCloseAutoFocus={(e) => { const el = returnTo?.current; if (el?.isConnected) { e.preventDefault(); el.focus(); } }} className="fixed z-[101] inset-x-0 bottom-0 sm:inset-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 w-full sm:w-[calc(100%-2rem)] sm:max-w-xl max-h-[88svh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-panel border border-borderLine p-5 sm:p-6 outline-none">
          {opp && <Body m={m} o={opp} onModel={onModel} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Body({ m, o, onModel }: { m: Market; o: Opp; onModel?: (id: string) => void }) {
  const tok = m.tokens[o.asset];
  const venueImg = (key: string) => m.venues.find((v) => v.key === key)?.image ?? null;
  const rates = useMemo(() => m.quotes.filter((q) => q.asset === o.asset).sort((a, b) => b.hourlyPct - a.hourlyPct), [m, o.asset]);
  const hold = m.assumptions.holdHours;

  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <TokenLogo src={tok?.image} label={o.asset} kind={tok?.kind} size={40} />
          <div className="min-w-0">
            <Dialog.Title className="font-heading font-bold text-xl">{o.asset}</Dialog.Title>
            <Dialog.Description className="text-sm text-muted truncate">
              {tok?.name ?? o.asset}{tok && tok.kind !== "crypto" && <> · {KIND_LABEL[tok.kind]}</>}{tok?.price != null && <> · {price(tok.price)}</>}{tok?.change24h != null && <> · {signedPct(tok.change24h, 1)} 24h</>}
            </Dialog.Description>
          </div>
        </div>
        <Dialog.Close className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0" aria-label="Close"><X className="w-4 h-4" /></Dialog.Close>
      </div>

      <div className="mt-5 rounded-2xl bg-background border border-borderLine p-4 text-center">
        <div className={`font-heading font-extrabold text-3xl num ${o.tradable ? "" : "text-muted"}`}>{signedPct(o.netAprPct, 1)}</div>
        <div className="text-xs text-muted mt-1">Net APR over a {Math.round(hold / 24)}-day hold, after every cost</div>
        <div className="mt-3 inline-flex h-7 px-3 items-center rounded-full border border-borderLine text-xs font-medium">{o.tradable ? (o.verified ? "Passes every check" : "Passes, venue unverified") : "Blocked by a risk check"}</div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Leg title="Short perp" img={venueImg(o.short.venue.key)} name={o.short.venue.name} line1={`${signedPct(o.short.aprPct, 1)} funding APR`} line2={`${signedPct(o.short.ratePct, 4)} every ${o.short.venue.intervalH}h · OI ${compactUsd(o.short.openInterest)}`} />
        {o.long ? (
          <Leg title="Long perp" img={venueImg(o.long.venue.key)} name={o.long.venue.name} line1={`${signedPct(o.long.aprPct, 1)} funding APR`} line2={`${signedPct(o.long.ratePct, 4)} every ${o.long.venue.intervalH}h · OI ${compactUsd(o.long.openInterest)}`} />
        ) : o.spot ? (
          <Leg title={tok?.spotLabel ? `Long ${tok.spotLabel} spot` : "Long spot"} img={tok?.image} name={o.spot.dex} line1={`${compactUsd(o.spot.reserveUsd)} pool liquidity`} line2={`${o.spot.poolName.replace(/\s+\d+(\.\d+)?%$/, "")} · fee ${o.spot.feePct}%`} />
        ) : null}
      </div>

      <dl className="mt-5 text-sm divide-y divide-borderLine">
        <Row k="Gross spread" v={`${pct(o.grossAprPct, 2)} APR`} />
        {o.costBreakdown.map((c) => <Row key={c.label} k={c.label} v={`${c.pct.toFixed(3)}%`} />)}
        <Row k="Breakeven" v={hours(o.breakevenHours)} />
        <Row k={`Net on ${compactUsd(m.assumptions.notional)}`} v={`${o.netUsd >= 0 ? "" : "-"}${usd(Math.abs(o.netUsd))}`} strong />
      </dl>

      {o.flags.length > 0 && (
        <ul className="mt-5 space-y-2">
          {o.flags.map((f) => (
            <li key={f.text} className="flex gap-2.5 text-sm">
              <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${f.level === "block" ? "bg-error" : f.level === "warn" ? "bg-warning" : "bg-white/30"}`} aria-hidden />
              <span><span className="sr-only">{f.level}: </span>{f.text}</span>
            </li>
          ))}
        </ul>
      )}

      {rates.length > 1 && (
        <div className="mt-6">
          <div className="text-sm font-semibold mb-2">{o.asset} funding on Solana</div>
          <div className="rounded-2xl border border-borderLine divide-y divide-borderLine">
            {rates.map((q) => (
              <div key={q.venue.key} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="flex items-center gap-2"><TokenLogo src={venueImg(q.venue.key)} label={q.venue.name} size={20} />{q.venue.name}</span>
                <span className="num">{signedPct(q.aprPct, 1)} <span className="text-muted">APR</span></span>
              </div>
            ))}
          </div>
        </div>
      )}

      {o.spot?.pools && o.spot.pools.length > 1 && (
        <div className="mt-6">
          <div className="text-sm font-semibold mb-2">{o.asset} spot liquidity on Solana</div>
          <div className="rounded-2xl border border-borderLine divide-y divide-borderLine">
            {o.spot.pools.map((p) => (
              <a key={p.address} href={`https://www.geckoterminal.com/solana/pools/${p.address}`} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-white/[0.03]">
                <span className="truncate">{p.dex} <span className="text-muted">{p.name.replace(/\s+\d+(\.\d+)?%$/, "")}</span></span>
                <span className="num shrink-0">{compactUsd(p.reserveUsd)}</span>
              </a>
            ))}
          </div>
        </div>
      )}

      {o.spot && <Hedge pool={o.spot.poolAddress} />}

      <div className="mt-6 flex flex-col sm:flex-row gap-2">
        {onModel && <button onClick={() => onModel(o.id)} className="flex-1 h-12 rounded-full bg-accent hover:bg-accentHover text-white font-semibold transition-colors">Model this position</button>}
        {o.spot && (
          <a href={`https://www.geckoterminal.com/solana/pools/${o.spot.poolAddress}`} target="_blank" rel="noreferrer" className="flex-1 h-12 rounded-full border border-white/20 hover:bg-white/5 font-semibold inline-flex items-center justify-center gap-1.5 transition-colors">View pool <ArrowUpRight className="w-4 h-4" /></a>
        )}
      </div>
      <CoinGeckoCredit onchain={!!o.spot} className="mt-4 text-center" />
    </>
  );
}

const Row = ({ k, v, strong }: { k: string; v: string; strong?: boolean }) => (
  <div className="flex justify-between gap-4 py-2.5"><dt className="text-muted">{k}</dt><dd className={`num text-right ${strong ? "font-semibold" : ""}`}>{v}</dd></div>
);

function Leg({ title, img, name, line1, line2 }: { title: string; img?: string | null; name: string; line1: string; line2: string }) {
  return (
    <div className="rounded-2xl border border-borderLine p-4 min-w-0">
      <div className="text-xs text-muted">{title}</div>
      <div className="mt-2 flex items-center gap-2 font-semibold min-w-0"><TokenLogo src={img} label={name} size={22} /><span className="truncate">{name}</span></div>
      <div className="mt-2 text-sm num">{line1}</div>
      <div className="mt-0.5 text-xs text-muted num truncate">{line2}</div>
    </div>
  );
}

function Hedge({ pool }: { pool: string }) {
  const r = useJson<{ series: { t: number; c: number }[]; risk: { annualVolPct: number; dailyMovePct: number; maxLeverage: number } | null }>(`/api/market/hedge?pool=${pool}`, 0);
  const data = useMemo(() => (r.data?.series ?? []).map((p) => ({ t: p.t, v: p.c })), [r.data]);
  return (
    <div className="mt-6">
      <div className="text-sm font-semibold mb-2">Spot price, 30 days</div>
      {!r.data ? (r.error ? <p className="text-sm text-muted">{r.error}</p> : <Skeleton className="h-40" />) : data.length < 2 ? <p className="text-sm text-muted">Not enough price history for this pool.</p> : (
        <>
          <AreaChart data={data} format={price} height={140} />
          {r.data.risk && (
            <p className="mt-3 text-xs text-muted text-center num">
              {pct(r.data.risk.annualVolPct, 0)} annual volatility. Keep the short leg at or below {r.data.risk.maxLeverage}x so a {pct(r.data.risk.dailyMovePct, 1)} day does not liquidate it.
            </p>
          )}
        </>
      )}
    </div>
  );
}
