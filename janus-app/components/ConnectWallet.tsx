"use client";

import React, { useState, useEffect, useRef } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { ChevronDown, LogOut, CheckCircle2, Copy, ExternalLink, Wallet } from "lucide-react";
import { getSolscanAddressUrl } from "@/lib/constants";

export default function ConnectWallet() {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mounted, setMounted] = useState(false);

  const { publicKey, connected, disconnect, wallet } = useWallet();
  const { setVisible } = useWalletModal();
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const formatAddress = (addr: string | undefined) => {
    if (!addr) return "";
    return `${addr.substring(0, 4)}...${addr.substring(addr.length - 4)}`;
  };

  const handleCopy = () => {
    if (!publicKey) return;
    navigator.clipboard.writeText(publicKey.toBase58());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  if (!mounted) {
    return <div className="w-36 h-10 bg-white/5 animate-pulse rounded-full border border-white/10" />;
  }

  // Not connected state -> triggers the Solana Wallet Adapter Modal
  if (!connected || !publicKey) {
    return (
      <button
        onClick={() => setVisible(true)}
        className="flex items-center gap-2 px-4 py-2 rounded-full bg-gradient-to-r from-purple-600 via-indigo-600 to-emerald-500 hover:opacity-90 text-white font-medium text-sm transition-all duration-200 shadow-lg shadow-purple-500/20 active:scale-95"
      >
        <Wallet className="w-4 h-4" />
        <span>Connect Solana</span>
      </button>
    );
  }

  const base58 = publicKey.toBase58();

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-zinc-900/90 border border-zinc-700/60 hover:border-zinc-500 text-zinc-100 font-mono text-sm transition-all shadow-sm"
      >
        {wallet?.adapter.icon ? (
          <img
            src={wallet.adapter.icon}
            alt={wallet.adapter.name}
            className="w-5 h-5 rounded-full object-contain"
          />
        ) : (
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
        )}
        <span>{formatAddress(base58)}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-64 bg-zinc-900/95 backdrop-blur-xl border border-zinc-800 rounded-2xl shadow-2xl p-3 z-50 animate-in fade-in zoom-in-95 duration-150">
          <div className="px-2 py-2 border-b border-zinc-800/80 mb-2">
            <div className="text-xs text-zinc-400 uppercase tracking-wider font-semibold">Connected Solana Wallet</div>
            <div className="font-mono text-sm text-zinc-200 break-all mt-1">{formatAddress(base58)}</div>
          </div>

          <div className="flex flex-col gap-1">
            <button
              onClick={handleCopy}
              className="flex items-center justify-between w-full px-3 py-2 rounded-xl text-xs text-zinc-300 hover:bg-zinc-800/80 hover:text-white transition-colors"
            >
              <span className="flex items-center gap-2">
                {copied ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                {copied ? "Copied!" : "Copy Address"}
              </span>
            </button>

            <a
              href={getSolscanAddressUrl(base58)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between w-full px-3 py-2 rounded-xl text-xs text-zinc-300 hover:bg-zinc-800/80 hover:text-white transition-colors"
            >
              <span className="flex items-center gap-2">
                <ExternalLink className="w-4 h-4" />
                View on Solscan
              </span>
            </a>

            <button
              onClick={() => {
                disconnect();
                setIsOpen(false);
              }}
              className="flex items-center justify-between w-full px-3 py-2 rounded-xl text-xs text-red-400 hover:bg-red-500/10 hover:text-red-300 transition-colors mt-1"
            >
              <span className="flex items-center gap-2">
                <LogOut className="w-4 h-4" />
                Disconnect
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
