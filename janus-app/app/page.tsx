"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Marquee from "react-fast-marquee";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import HeroPlanet from "@/components/HeroPlanet";
import { Reveal } from "@/components/landing/Reveal";
import { Stat } from "@/components/landing/Stat";
import { getVaultStats, VaultStats } from "@/lib/janus-program";
import { spreadPct, timeAgo, usd } from "@/lib/format";

const MARKETS = ["SOL", "BTC", "ETH", "JUP", "JTO", "PYTH", "BONK", "WIF"];

const STEPS = [
  { t: "Scan", d: "Funding rates across every market, every 15 minutes." },
  { t: "Hedge", d: "Short the perp where funding pays, hold the same size in spot. Price direction cancels out." },
  { t: "Compound", d: "Profit is booked on-chain. Your jUSDC is worth more each time." },
];

const SAFETY = [
  ["48h withdrawal queue", "Enforced by the program."],
  ["5-of-9 multisig", "No single key controls settings."],
  ["5% insurance fund", "Taken from every profitable trade."],
  ["On-chain ledger", "Every execution, permanently logged."],
];

interface Exec { id: string; asset: string; route: string; spread: string; yieldAmount: number; timestamp: number }

export default function Home() {
  const [stats, setStats] = useState<VaultStats | null>(null);
  const [feed, setFeed] = useState<Exec[] | null>(null);
  const [demo, setDemo] = useState(true);

  useEffect(() => {
    getVaultStats().then(setStats);
    const load = () =>
      fetch("/api/executions").then((r) => r.json()).then((j) => { setFeed((j.executions || []).slice(0, 4)); setDemo(!!j.demo); }).catch(() => setFeed([]));
    load();
    const i = setInterval(load, 20000);
    return () => clearInterval(i);
  }, []);

  return (
    <div className="relative overflow-x-hidden">
      {/* HERO */}
      <section className="relative min-h-[100svh] flex flex-col items-center justify-center text-center px-5 pt-24 sm:pt-40 pb-14">
        <HeroPlanet />
        <div className="relative z-10 flex flex-col items-center max-w-4xl">
          <motion.h1 initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }}
            className="font-heading font-extrabold text-[clamp(2.6rem,7.5vw,5.5rem)] leading-[1.02] tracking-tight text-balance">
            Market-neutral yield.<br />On Solana.
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.2 }}
            className="mt-6 max-w-md text-base sm:text-lg text-muted leading-relaxed text-balance">
            Funding rate arbitrage, hedged on both sides. Deposit USDC and let the spread do the work.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.35 }}
            className="mt-9 flex flex-col sm:flex-row items-center gap-3">
            <Link href="/app" className="group h-12 px-7 rounded-full bg-accent hover:bg-accentHover text-white font-semibold inline-flex items-center gap-2 transition-colors">
              Launch App <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <Link href="/docs" className="h-12 px-7 rounded-full border border-white/20 hover:bg-white/5 font-semibold inline-flex items-center transition-colors">
              Docs
            </Link>
          </motion.div>
        </div>

        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.55 }}
          className="relative z-10 mt-14 w-full max-w-2xl rounded-3xl border border-borderLine bg-panel grid grid-cols-3 divide-x divide-borderLine">
          <Stat label="TVL" value={stats?.tvl ?? 0} format={{ style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }} />
          <Stat label="30d APY" value={stats?.apy ?? 0} format={{ minimumFractionDigits: 1, maximumFractionDigits: 1, style: "unit", unit: "percent" } as never} />
          <Stat label="jUSDC price" value={stats?.sharePrice ?? 1} format={{ style: "currency", currency: "USD", minimumFractionDigits: 4, maximumFractionDigits: 4 }} />
        </motion.div>
        {(stats?.preview ?? true) && <p className="relative z-10 mt-3 text-[11px] text-muted/70">Devnet preview figures</p>}
      </section>

      {/* VENUES */}
      <section className="border-y border-borderLine py-5" aria-label="Markets scanned">
        <Marquee speed={32} gradient={false} pauseOnHover>
          {MARKETS.map((v) => <span key={v} className="mx-9 text-sm font-semibold text-muted">{v}</span>)}
        </Marquee>
      </section>

      {/* HOW */}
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

      {/* FEED */}
      <section className="max-w-2xl mx-auto px-5 pb-24 md:pb-32 text-center">
        <Reveal>
          <h2 className="font-heading font-extrabold text-3xl md:text-4xl tracking-tight">Recent executions</h2>
          {demo && <p className="mt-2 text-xs text-muted">Sample data until the Solana keeper is live</p>}
        </Reveal>
        <Reveal delay={0.08} className="mt-8">
          <div className="rounded-3xl border border-borderLine bg-panel overflow-hidden text-left">
            {feed === null ? (
              <div className="p-5 space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-12 rounded-xl bg-white/5 animate-pulse" />)}</div>
            ) : feed.map((e) => (
              <div key={e.id} className="flex items-center justify-between gap-4 px-5 py-4 border-b last:border-b-0 border-borderLine">
                <div className="min-w-0">
                  <div className="font-semibold">{e.asset}</div>
                  <div className="text-xs text-muted mt-0.5 truncate">{e.route}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-semibold num">{spreadPct(e.spread)}</div>
                  <div className="text-xs text-muted mt-0.5 num">{usd(e.yieldAmount)} · {timeAgo(e.timestamp)}</div>
                </div>
              </div>
            ))}
          </div>
          <Link href="/ledger" className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-foreground transition-colors">
            Full ledger <ArrowRight className="w-4 h-4" />
          </Link>
        </Reveal>
      </section>

      {/* SAFETY */}
      <section className="max-w-4xl mx-auto px-5 pb-24 md:pb-32 text-center">
        <Reveal><h2 className="font-heading font-extrabold text-3xl md:text-4xl tracking-tight">Built to be safe</h2></Reveal>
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
