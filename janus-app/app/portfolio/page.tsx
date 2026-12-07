"use client";

import React, { useState, useEffect } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import {
  Wallet,
  ArrowUpRight,
  ExternalLink,
  Loader2,
  TrendingUp,
  ShieldCheck,
  CheckCircle2
} from "lucide-react";
import Link from "next/link";
import AssetLogo from "@/components/AssetLogo";
import ConnectWallet from "@/components/ConnectWallet";
import { getSolscanAddressUrl, getSolscanTxUrl, JANUS_VAULT_PDA, SOLANA_NETWORK } from "@/lib/constants";

interface ExecutionItem {
  id: string;
  signature?: string;
  asset: string;
  route: string;
  spread: string;
  volume: number;
  yieldAmount: number;
  status: string;
  timestamp: number;
  blockTime: string;
}

export default function PortfolioDashboard() {
  const { publicKey, connected } = useWallet();
  const [mounted, setMounted] = useState(false);
  const [userShares, setUserShares] = useState(0);
  const [usdcBalance, setUsdcBalance] = useState(2500);
  const [history, setHistory] = useState<ExecutionItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  const base58 = publicKey?.toBase58();

  useEffect(() => {
    setMounted(true);
    if (typeof window !== "undefined" && base58) {
      const savedShares = localStorage.getItem(`janus_shares_${base58}`);
      if (savedShares) setUserShares(parseFloat(savedShares));
      const savedUsdc = localStorage.getItem(`janus_usdc_${base58}`);
      if (savedUsdc) setUsdcBalance(parseFloat(savedUsdc));
    }
  }, [base58]);

  // Fetch recent executions
  useEffect(() => {
    async function loadExecutions() {
      try {
        const res = await fetch('/api/executions');
        const json = await res.json();
        if (json.success && Array.isArray(json.executions)) {
          setHistory(json.executions.slice(0, 8));
        }
      } catch (e) {
        console.warn("Failed to load executions:", e);
      } finally {
        setLoadingHistory(false);
      }
    }
    loadExecutions();
  }, []);

  if (!mounted) {
    return (
      <div className="min-h-screen bg-background py-32 flex justify-center px-4">
        <div className="w-full max-w-5xl space-y-6 animate-pulse">
          <div className="h-10 w-48 bg-white/5 rounded-2xl" />
          <div className="h-44 w-full bg-panel border border-borderLine rounded-3xl" />
        </div>
      </div>
    );
  }

  if (!connected || !publicKey) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center pt-32 pb-24 px-4">
        <div className="bg-panel border border-borderLine rounded-3xl p-10 shadow-premium dark:shadow-premium-dark backdrop-blur-xl text-center max-w-md w-full">
          <div className="w-16 h-16 rounded-full bg-purple-500/10 border border-purple-500/20 flex items-center justify-center mx-auto mb-6">
            <Wallet className="w-8 h-8 text-purple-400" />
          </div>
          <h2 className="text-2xl font-bold font-heading mb-2">Connect Solana Wallet</h2>
          <p className="text-slate-500 text-sm mb-6">
            Connect your Phantom, Solflare, or Backpack wallet to inspect your Solana vault positions and yield.
          </p>
          <div className="flex justify-center">
            <ConnectWallet />
          </div>
        </div>
      </div>
    );
  }

  const estimatedAPY = 38.6;
  const portfolioValueUsd = userShares * 1.0;
  const dailyYield = (portfolioValueUsd * (estimatedAPY / 100)) / 365;
  const monthlyYield = dailyYield * 30;

  return (
    <div className="relative min-h-screen bg-background text-foreground py-24 px-4 flex justify-center">
      <div className="w-full max-w-5xl">
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center pb-6 mb-8 border-b border-borderLine gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-3xl md:text-4xl font-extrabold font-heading text-foreground">
                Your Solana Portfolio
              </h1>
              <span className="px-2.5 py-1 rounded-full text-xs font-mono font-semibold bg-purple-500/10 text-purple-400 border border-purple-500/20">
                {SOLANA_NETWORK === 'devnet' ? 'Solana Devnet' : 'Solana Mainnet'}
              </span>
            </div>
            <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">
              Active capital, automated delta-neutral yield, and trade executions.
            </p>
          </div>

          <Link
            href="/app"
            className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-accent text-white font-bold text-sm shadow-lg shadow-accent/20 hover:opacity-90 active:scale-95 transition-all"
          >
            <span>Deposit / Withdraw</span>
            <ArrowUpRight className="w-4 h-4" />
          </Link>
        </div>

        {/* Portfolio Value Summary Card */}
        <div className="bg-panel border border-borderLine rounded-[32px] p-6 sm:p-8 mb-8 shadow-premium dark:shadow-premium-dark backdrop-blur-xl relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-accent/10 rounded-full blur-3xl -z-10" />
          
          <div className="text-xs font-mono font-semibold text-slate-400 uppercase tracking-widest mb-1">
            Total Vault Position Value
          </div>
          <div className="text-4xl sm:text-5xl font-heading font-extrabold text-foreground tracking-tight">
            ${portfolioValueUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span className="text-sm font-mono text-slate-400 font-normal">USDC</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 pt-6 border-t border-borderLine/50 text-xs">
            <div>
              <div className="text-slate-500 uppercase font-mono tracking-wider">Vault Shares</div>
              <div className="font-mono text-foreground font-bold text-base mt-0.5">{userShares.toFixed(2)} jUSDC</div>
            </div>
            <div>
              <div className="text-slate-500 uppercase font-mono tracking-wider">Projected APY</div>
              <div className="font-mono text-emerald-400 font-bold text-base mt-0.5">+{estimatedAPY}%</div>
            </div>
            <div>
              <div className="text-slate-500 uppercase font-mono tracking-wider">Est. 24h Yield</div>
              <div className="font-mono text-foreground font-bold text-base mt-0.5">+${dailyYield.toFixed(4)}</div>
            </div>
            <div>
              <div className="text-slate-500 uppercase font-mono tracking-wider">Est. 30d Yield</div>
              <div className="font-mono text-accent font-bold text-base mt-0.5">+${monthlyYield.toFixed(2)}</div>
            </div>
          </div>
        </div>

        {/* Recent Automated Arbitrage Trades */}
        <div className="bg-panel border border-borderLine rounded-[32px] p-6 sm:p-8 shadow-premium dark:shadow-premium-dark backdrop-blur-xl">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="font-heading font-bold text-xl text-foreground">Recent Protocol Arbitrage</h3>
              <p className="text-slate-500 text-xs mt-0.5">Automated basis and perpetual trades executed on Solana Devnet.</p>
            </div>
            <a
              href={getSolscanAddressUrl(base58 || '')}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 text-xs text-purple-400 hover:text-purple-300 transition-colors font-mono"
            >
              <span>View Solscan</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-borderLine text-slate-500 uppercase tracking-wider font-semibold">
                  <th className="py-3">Asset</th>
                  <th className="py-3">Route</th>
                  <th className="py-3 text-right">Spread</th>
                  <th className="py-3 text-right">Yield</th>
                  <th className="py-3 text-right">Solscan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borderLine/50">
                {loadingHistory ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      <td className="py-3"><div className="h-4 w-12 bg-slate-800 rounded" /></td>
                      <td className="py-3"><div className="h-4 w-32 bg-slate-800 rounded" /></td>
                      <td className="py-3"><div className="h-4 w-12 bg-slate-800 rounded ml-auto" /></td>
                      <td className="py-3"><div className="h-4 w-12 bg-slate-800 rounded ml-auto" /></td>
                      <td className="py-3"><div className="h-4 w-16 bg-slate-800 rounded ml-auto" /></td>
                    </tr>
                  ))
                ) : history.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      No executions recorded yet.
                    </td>
                  </tr>
                ) : (
                  history.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-800/20 transition-colors">
                      <td className="py-3 font-bold text-foreground flex items-center gap-2">
                        <AssetLogo asset={tx.asset} size={18} />
                        {tx.asset}
                      </td>
                      <td className="py-3 text-slate-400 font-mono text-[11px]">{tx.route}</td>
                      <td className="py-3 text-right font-mono text-emerald-400 font-bold">{tx.spread}</td>
                      <td className="py-3 text-right font-mono text-foreground">${tx.yieldAmount.toFixed(4)}</td>
                      <td className="py-3 text-right">
                        <a
                          href={getSolscanTxUrl(tx.signature || tx.id)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-purple-400 hover:text-purple-300"
                        >
                          <span>{tx.id.substring(0, 6)}...</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
