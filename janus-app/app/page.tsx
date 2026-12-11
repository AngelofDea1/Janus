"use client";

import React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import HeroPlanet from "@/components/HeroPlanet";
import CoinGeckoCredit from "@/components/CoinGeckoCredit";
import TokenLogo from "@/components/TokenLogo";
import { Reveal } from "@/components/landing/Reveal";
import { Stat } from "@/components/landing/Stat";
import { useLedger, useMarket, useProtocol } from "@/lib/hooks";
import { amount, isLegacyRoute, pct, signedPct, timeAgo } from "@/lib/format";
import { explorerTx } from "@/lib/config";

const STEPS = [
  { t: "Scan", d: "Every token on Solana perp DEXes, with funding, open interest and pool liquidity from CoinGecko." },
  { t: "Hedge", d: "Take the side of a Solana perp that funding pays and hold the opposite side at the same size. Price moves cancel out." },
  { t: "Settle", d: "Profit lands in the vault on Solana. Your jUSDC is worth more each time." },
];

const SAFETY = [
  ["Timelocked exits", "Withdrawals unlock after a delay set in the program."],
  ["Keeper can only harvest", "It has no path to user deposits."],
  ["Insurance fund", "A cut of every harvest, held by the program."],
  ["Public ledger", "Every harvest is an on-chain event."],
];

export default function Home() {
  const protocol = useProtocol();
  const market = useMarket();
  const harvests = useLedger({ kind: "YieldHarvested" });
  const reduce = useReducedMotion();
  const fade = (delay: number) => ({ initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: reduce ? { duration: 0 } : { duration: 0.65, delay } });

  const usdc = protocol.data?.vaults.find((v) => v.symbol === "USDC");
  const recent = (harvests.data?.events ?? []).filter((e) => e.kind === "YieldHarvested" && !isLegacyRoute(e.route)).slice(0, 4);
  const seen = new Set<string>();
  // the home page shows what passes; blocked pairs with eye-catching APRs stay on Analytics, where their reason is shown
  const ranked = market.data?.opportunities ?? [];
  const top = [...ranked.filter((o) => o.tradable), ...ranked.filter((o) => !o.tradable)].filter((o) => (seen.has(o.asset) ? false : (seen.add(o.asset), true))).slice(0, 4);
  const tape = (market.data?.quotes ?? []).slice().sort((a, b) => b.openInterest - a.openInterest).slice(0, 18);
  const logo = (asset: string) => market.data?.tokens[asset]?.image ?? null;

  return (
    <div className="relative overflow-x-hidden">
      <section className="relative min-h-[100svh] flex flex-col items-center justify-center text-center px-5 pt-24 sm:pt-40 pb-14">
        <HeroPlanet />
        <div className="relative z-10 flex flex-col items-center max-w-6xl">
          <motion.h1 {...fade(0)} className="font-heading font-extrabold text-[clamp(2.4rem,7vw,5.25rem)] leading-[1.04] tracking-tight text-balance">
            <span className="sm:whitespace-nowrap">Earn the funding rate.</span><br /><span className="sm:whitespace-nowrap">Without betting on price.</span>
          </motion.h1>
          <motion.p {...fade(0.15)} className="mt-6 max-w-md text-base sm:text-lg text-muted leading-relaxed text-balance">
            Funding rate arbitrage on Solana perp DEXes, hedged with spot on Solana DEXes. Deposit USDC or USDT and let the spread do the work.
          </motion.p>
          <motion.div {...fade(0.3)} className="mt-9 flex flex-col sm:flex-row items-center gap-3">
            <Link href="/app" className="group h-12 px-7 rounded-full bg-accent hover:bg-accentHover text-white font-semibold inline-flex items-center gap-2 transition-colors">
              Launch App <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <Link href="/docs" className="h-12 px-7 rounded-full border border-white/20 hover:bg-white/5 font-semibold inline-flex items-center transition-colors">Read Docs</Link>
          </motion.div>
        </div>

        <motion.div {...fade(0.45)} className="relative z-10 mt-14 w-full max-w-2xl rounded-3xl border border-borderLine bg-panel grid grid-cols-3 divide-x divide-borderLine">
          <Stat label="Protocol TVL" value={protocol.data?.tvl ?? 0} format={{ style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }} />
          <Stat label="Trailing APY" value={usdc?.apyPct ?? 0} format={{ maximumFractionDigits: 1, minimumFractionDigits: 1 }} suffix="%" />
          <Stat label="jUSDC price" value={usdc?.sharePrice ?? 1} format={{ minimumFractionDigits: 4, maximumFractionDigits: 4 }} />
        </motion.div>
        <p className="relative z-10 mt-3 text-[11px] text-muted">Live from Solana devnet</p>
      </section>

      {tape.length > 0 && (
        <section className="border-y border-borderLine py-4" aria-label="Live funding rates">
          <div className="marquee overflow-hidden">
            <div className="marquee-track">
            {[...tape, ...tape].map((q, i) => (
              <span key={q.asset + q.venue.key + i} aria-hidden={i >= tape.length} className="mx-6 inline-flex shrink-0 items-center gap-2 text-sm num text-muted">
                <TokenLogo src={logo(q.asset)} label={q.asset} kind={market.data?.tokens[q.asset]?.kind} size={20} />
                <span className="text-foreground font-semibold">{q.asset}</span> {q.venue.name} {signedPct(q.aprPct, 1)}
              </span>
            ))}
            </div>
          </div>
        </section>
      )}

      <section className="max-w-4xl mx-auto px-5 py-24 md:py-32 text-center">
        <Reveal><h2 className="font-heading font-extrabold text-3xl md:text-4xl tracking-tight">How it works</h2></Reveal>
        <div className="mt-12 grid md:grid-cols-3 gap-4">
          {STEPS.map((s, i) => (
            <Reveal key={s.t} delay={i * 0.07}>
              <div className="h-full rounded-3xl border border-borderLine bg-panel p-7">
                <div className="text-xs text-muted num">0{i + 1}</div>
                <h3 className="mt-2 font-heading font-bold text-xl">{s.t}</h3>
                <p className="mt-2 text-sm text-muted leading-relaxed">{s.d}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="max-w-2xl mx-auto px-5 pb-24 md:pb-32 text-center">
        <Reveal>
          <h2 className="font-heading font-extrabold text-3xl md:text-4xl tracking-tight">Spreads right now</h2>
          <p className="mt-3 text-sm text-muted">Net of fees, spread and slippage over a 14-day hold. Janus only trades the ones that pass every check.</p>
        </Reveal>
        <Reveal delay={0.08} className="mt-8">
          <div className="rounded-3xl border border-borderLine bg-panel overflow-hidden text-left">
            {!market.data ? (
              market.error ? <p className="p-6 text-sm text-muted text-center">Market data is unavailable right now.</p>
                : <div className="p-5 space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-12 rounded-xl bg-white/5 animate-pulse" />)}</div>
            ) : top.length === 0 ? <p className="p-6 text-sm text-muted text-center">No pairs right now.</p> : top.map((o) => (
              <div key={o.id} className="flex items-center justify-between gap-4 px-5 py-4 border-b last:border-b-0 border-borderLine">
                <div className="flex items-center gap-3 min-w-0">
                  <TokenLogo src={logo(o.asset)} label={o.asset} kind={market.data?.tokens[o.asset]?.kind} size={32} />
                  <div className="min-w-0">
                    <div className="font-semibold">{o.asset}</div>
                    <div className="text-xs text-muted mt-0.5 truncate">Short {o.short.venue.name} · Long {o.long ? o.long.venue.name : `${o.spot?.dex ?? "Solana"} spot`}</div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className={`text-sm font-semibold num ${o.tradable ? "" : "text-muted"}`}>{signedPct(o.netAprPct, 1)}</div>
                  <div className="text-xs text-muted mt-0.5">{o.tradable ? "net APR" : "fails checks"}</div>
                </div>
              </div>
            ))}
          </div>
          <CoinGeckoCredit className="mt-3" />
          <Link href="/analytics" className="mt-4 inline-flex items-center gap-1.5 h-11 text-sm font-semibold text-muted hover:text-foreground transition-colors">
            Open Analytics <ArrowRight className="w-4 h-4" />
          </Link>
        </Reveal>
      </section>

      <section className="max-w-2xl mx-auto px-5 pb-24 md:pb-32 text-center">
        <Reveal><h2 className="font-heading font-extrabold text-3xl md:text-4xl tracking-tight">Recent harvests</h2></Reveal>
        <Reveal delay={0.08} className="mt-8">
          <div className="rounded-3xl border border-borderLine bg-panel overflow-hidden text-left">
            {!harvests.data ? <div className="p-5 space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-12 rounded-xl bg-white/5 animate-pulse" />)}</div>
              : recent.length === 0 ? <p className="p-6 text-sm text-muted text-center">The keeper harvests when a pair clears every check. None yet today.</p>
              : recent.map((e) => e.kind === "YieldHarvested" && (
                <a key={e.sig} href={explorerTx(e.sig)} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-4 px-5 py-4 border-b last:border-b-0 border-borderLine hover:bg-white/[0.02]">
                  <div className="flex items-center gap-3 min-w-0"><TokenLogo src={e.image ?? logo(e.asset)} label={e.asset} kind={market.data?.tokens[e.asset]?.kind} size={32} /><div className="min-w-0"><div className="font-semibold truncate">{e.route}</div><div className="text-xs text-muted mt-0.5 num">{pct(e.spreadBps / 100, 1)} gross APR</div></div></div>
                  <div className="text-right shrink-0"><div className="text-sm font-semibold num">+{amount(e.amount - e.fee, 4)}</div><div className="text-xs text-muted mt-0.5 num">{timeAgo(e.ts)}</div></div>
                </a>
              ))}
          </div>
          <Link href="/ledger" className="mt-4 inline-flex items-center gap-1.5 h-11 text-sm font-semibold text-muted hover:text-foreground transition-colors">View Full Ledger <ArrowRight className="w-4 h-4" /></Link>
        </Reveal>
      </section>

      <section className="max-w-4xl mx-auto px-5 pb-24 md:pb-32 text-center">
        <Reveal><h2 className="font-heading font-extrabold text-3xl md:text-4xl tracking-tight">Built to be checked</h2></Reveal>
        <Reveal delay={0.08} className="mt-10">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-px rounded-3xl overflow-hidden bg-borderLine border border-borderLine">
            {SAFETY.map(([t, d]) => (
              <div key={t} className="bg-panel p-6">
                <div className="font-heading font-bold text-sm">{t}</div>
                <p className="mt-1.5 text-xs text-muted leading-relaxed">{d}</p>
              </div>
            ))}
          </div>
        </Reveal>
      </section>
    </div>
  );
}
