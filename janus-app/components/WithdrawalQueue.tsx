"use client";

import React, { useEffect, useState } from "react";
import { Clock, CheckCircle, Loader2 } from "lucide-react";
import type { WithdrawalRequestView } from "@/hooks/useJanusVault";

interface Props {
  asset: string;
  requests: WithdrawalRequestView[];
  withdrawalDelay: number;
  isProcessing: boolean;
  onClaim: (requestAddress: string) => void;
}

const fmtCountdown = (secs: number) => {
  if (secs <= 0) return "Ready";
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return m > 0 ? `${m}m ${s.toString().padStart(2, "0")}s` : `${s}s`;
};

export default function WithdrawalQueue({ asset, requests, withdrawalDelay, isProcessing, onClaim }: Props) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, []);

  const open = requests.filter((r) => !r.completed);
  const done = requests.filter((r) => r.completed).slice(0, 3);

  return (
    <div className="bg-panel border border-borderLine rounded-2xl p-6 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <h4 className="font-heading font-bold text-sm text-foreground flex items-center gap-2">
          <Clock className="w-4 h-4 text-purple-400" />
          <span>Withdrawal Queue</span>
        </h4>
        <span className="text-[11px] font-mono text-purple-300 font-semibold bg-purple-500/10 px-2 py-0.5 rounded-full">
          {fmtCountdown(withdrawalDelay)} delay
        </span>
      </div>

      {requests.length === 0 ? (
        <p className="text-slate-500 text-xs leading-relaxed">
          Withdrawals burn your j{asset} and queue the {asset} on-chain. After the delay you claim it here and it lands in your wallet.
        </p>
      ) : (
        <div className="space-y-2">
          {open.map((r) => {
            const left = r.unlockTime - now;
            const ready = left <= 0;
            return (
              <div key={r.address.toBase58()} className="flex items-center justify-between bg-black/5 dark:bg-[#09090b] rounded-xl px-3 py-2.5">
                <div>
                  <div className="text-sm font-semibold font-mono text-foreground">{r.assets.toFixed(2)} {asset}</div>
                  <div className="text-[11px] text-slate-500 font-mono">#{r.id} · {r.shares.toFixed(2)} j{asset} burned</div>
                </div>
                <button
                  onClick={() => onClaim(r.address.toBase58())}
                  disabled={!ready || isProcessing}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${
                    ready ? "bg-accent text-white hover:bg-accentHover" : "bg-black/5 dark:bg-white/5 text-slate-400 cursor-not-allowed"
                  }`}
                >
                  {isProcessing && ready ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : ready ? "Claim" : fmtCountdown(left)}
                </button>
              </div>
            );
          })}
          {done.map((r) => (
            <div key={r.address.toBase58()} className="flex items-center justify-between px-3 py-1.5 text-xs text-slate-500 font-mono">
              <span>#{r.id} · {r.assets.toFixed(2)} {asset}</span>
              <span className="flex items-center gap-1 text-emerald-400"><CheckCircle className="w-3.5 h-3.5" /> Claimed</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
