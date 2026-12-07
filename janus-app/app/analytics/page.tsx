"use client";

import React, { useState, useEffect } from "react";
import { 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  Tooltip, 
  ResponsiveContainer 
} from "recharts";
import { Activity, TrendingUp, ShieldCheck, Zap } from "lucide-react";
import ProfitCalculator from "@/components/ProfitCalculator";
import MarketMonitor from "@/components/MarketMonitor";

export default function AnalyticsDashboard() {
  const [mounted, setMounted] = useState(false);
  const [vaultTvl, setVaultTvl] = useState(2450890);
  const [targetAPY, setTargetAPY] = useState(38.6);

  useEffect(() => {
    setMounted(true);
  }, []);

  const formatLargeFloat = (num: number) => {
    if (!num || num === 0) return "0.00";
    if (num >= 1000000) return (num / 1000000).toFixed(2) + "M";
    if (num >= 1000) return (num / 1000).toFixed(2) + "K";
    return num.toFixed(2);
  };

  if (!mounted) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center">
        <Activity className="w-8 h-8 text-purple-400 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-background text-foreground transition-colors py-28 overflow-hidden flex justify-center">
      {/* Background Mesh */}
      <div className="absolute top-[10%] right-[10%] w-[30%] h-[40%] rounded-full bg-accent/5 dark:bg-accent/10 blur-[130px] pointer-events-none" />
      <div className="absolute bottom-[20%] left-[10%] w-[40%] h-[30%] rounded-full bg-purple-500/5 dark:bg-purple-500/10 blur-[100px] pointer-events-none" />

      <div className="relative z-10 w-full max-w-6xl px-4 md:px-6">
        {/* Header */}
        <div className="mb-10">
          <div className="flex items-center gap-3">
            <h1 className="text-4xl md:text-5xl font-extrabold font-heading tracking-tighter text-foreground">
              Analytics Overview
            </h1>
            <span className="px-2.5 py-1 rounded-full text-xs font-mono font-semibold bg-purple-500/10 text-purple-400 border border-purple-500/20">
              Solana Devnet
            </span>
          </div>
          <p className="text-base text-slate-500 dark:text-slate-400 font-medium max-w-2xl mt-2">
            Real-time on-chain analytics, funding rates, and automated arbitrage performance across Solana DEXes.
          </p>
        </div>

        {/* Floating Stats Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <div className="bg-panel border border-borderLine rounded-3xl p-6 shadow-sm backdrop-blur-md">
            <div className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-1.5">
              Target APY
            </div>
            <div className="text-3xl md:text-4xl font-heading font-bold text-emerald-400">
              +{targetAPY}%
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Market-Neutral Basis</div>
          </div>

          <div className="bg-panel border border-borderLine rounded-3xl p-6 shadow-sm backdrop-blur-md">
            <div className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-1.5">
              Vault TVL
            </div>
            <div className="text-3xl md:text-4xl font-heading font-bold text-foreground">
              ${formatLargeFloat(vaultTvl)}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">USDC Deposited</div>
          </div>

          <div className="bg-panel border border-borderLine rounded-3xl p-6 shadow-sm backdrop-blur-md">
            <div className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-1.5">
              Integrated Venues
            </div>
            <div className="text-3xl md:text-4xl font-heading font-bold text-purple-400">
              10
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Perp & Spot DEXes</div>
          </div>

          <div className="bg-panel border border-borderLine rounded-3xl p-6 shadow-sm backdrop-blur-md">
            <div className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-1.5">
              Average Gas Fee
            </div>
            <div className="text-3xl md:text-4xl font-heading font-bold text-foreground">
              0.000005 <span className="text-sm font-normal text-slate-400">SOL</span>
            </div>
            <div className="text-[11px] text-emerald-400 mt-1">~$0.001 per tx</div>
          </div>
        </div>

        {/* Live Market Monitor */}
        <div className="w-full">
          <MarketMonitor />
        </div>

        {/* Profit Calculator */}
        <div className="w-full">
          <ProfitCalculator />
        </div>
      </div>
    </div>
  );
}
