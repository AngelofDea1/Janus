"use client";

import React from "react";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { BROWSER_RPC_PATH, BROWSER_WS_URL, RPC_URL } from "@/lib/config";

// web3.js needs an absolute URL; the server render never makes RPC calls, so it can keep the public one.
const endpoint = typeof window === "undefined" ? RPC_URL : `${window.location.origin}${BROWSER_RPC_PATH}`;
const config = { commitment: "confirmed" as const, wsEndpoint: BROWSER_WS_URL };

/**
 * Phantom, Solflare, Backpack and every other Wallet Standard wallet register themselves,
 * so no adapter list is needed.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ConnectionProvider endpoint={endpoint} config={config}>
      <WalletProvider wallets={[]} autoConnect>
        {children}
      </WalletProvider>
    </ConnectionProvider>
  );
}
