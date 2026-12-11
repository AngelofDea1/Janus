/* eslint-disable @next/next/no-img-element -- wallet icons are data URIs from the wallet itself */
"use client";

import React, { useEffect, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import * as Dialog from "@radix-ui/react-dialog";
import { Copy, Check, LogOut, X, ArrowUpRight } from "lucide-react";
import { shortAddr, explorerAddr } from "@/lib/config";

export default function ConnectWallet({ className = "" }: { className?: string }) {
  const { wallets, select, connect, disconnect, publicKey, connected, connecting, wallet } = useWallet();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mounted, setMounted] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setMenu(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  // once a wallet is selected, connect
  useEffect(() => {
    if (wallet && !connected && !connecting && open) connect().then(() => setOpen(false)).catch(() => {});
  }, [wallet]); // only when the selected wallet changes

  if (!mounted) return <div className={`h-10 w-36 rounded-full bg-white/5 ${className}`} />;

  const base = "h-10 px-5 rounded-full text-sm font-semibold transition-colors";

  if (connected && publicKey) {
    const a = publicKey.toBase58();
    return (
      <div className={`relative ${className}`} ref={ref}>
        <button onClick={() => setMenu(!menu)} className={`${base} bg-white/[0.06] hover:bg-white/10 border border-borderLine flex items-center gap-2 num`}>
          {wallet?.adapter.icon && <img src={wallet.adapter.icon} alt="" className="w-4 h-4 rounded" />}
          {shortAddr(a)}
        </button>
        {menu && (
          <div className="absolute right-0 mt-3 w-60 rounded-2xl bg-panel border border-borderLine p-2 shadow-2xl shadow-black/60 z-50">
            <button onClick={() => { navigator.clipboard.writeText(a); setCopied(true); setTimeout(() => setCopied(false), 1200); }} className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm hover:bg-white/5">
              {copied ? "Copied" : "Copy address"} {copied ? <Check className="w-4 h-4 text-accent" /> : <Copy className="w-4 h-4 text-muted" />}
            </button>
            <a href={explorerAddr(a)} target="_blank" rel="noreferrer" className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm hover:bg-white/5">
              View on Solscan <ArrowUpRight className="w-4 h-4 text-muted" />
            </a>
            <button onClick={() => { disconnect(); setMenu(false); }} className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm text-foreground hover:bg-white/5">
              Disconnect <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    );
  }

  const installed = wallets.filter((w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable);
  const SUGGESTED = [
    { name: "Phantom", url: "https://phantom.com/download", icon: "/wallets/phantom.svg" },
    { name: "Solflare", url: "https://solflare.com/download", icon: "/wallets/solflare.svg" },
    { name: "Backpack", url: "https://backpack.app/downloads", icon: "/wallets/backpack.svg" },
  ].filter((s) => !installed.some((w) => w.adapter.name === s.name));

  return (
    <>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger asChild>
          <button className={`${base} bg-accent text-white hover:bg-accentHover ${className}`}>{connecting ? "Connecting…" : "Connect wallet"}</button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm" />
          <Dialog.Content className="fixed z-[101] left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-2rem)] max-w-sm rounded-3xl bg-panel border border-borderLine p-5 outline-none">
            <div className="flex items-center justify-between mb-4">
              <Dialog.Title className="font-heading font-bold text-lg">Connect a wallet</Dialog.Title>
              <Dialog.Close className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center" aria-label="Close"><X className="w-4 h-4" /></Dialog.Close>
            </div>
            <Dialog.Description className="sr-only">Choose a Solana wallet</Dialog.Description>
            <div className="space-y-2">
              {installed.map((w) => (
                <button key={w.adapter.name} onClick={() => select(w.adapter.name)}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] border border-borderLine transition-colors text-left">
                  <img src={w.adapter.icon} alt="" className="w-9 h-9 rounded-xl" />
                  <span className="font-semibold flex-1">{w.adapter.name}</span>
                  <span className="text-xs text-muted">Detected</span>
                </button>
              ))}
              {SUGGESTED.map((s) => (
                <a key={s.name} href={s.url} target="_blank" rel="noreferrer"
                  className="w-full flex items-center gap-3 p-3 rounded-2xl border border-borderLine hover:bg-white/[0.04] transition-colors">
                  <span className="w-9 h-9 rounded-xl bg-white/[0.06] flex items-center justify-center"><img src={s.icon} alt="" className="w-6 h-6" /></span>
                  <span className="font-semibold flex-1">{s.name}</span>
                  <span className="text-xs text-muted">Install</span>
                </a>
              ))}
              {installed.length === 0 && <p className="pt-2 text-xs text-muted text-center">No Solana wallet found in this browser. Install one, set it to devnet, then refresh.</p>}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
