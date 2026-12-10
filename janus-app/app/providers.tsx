"use client";

import React, { useMemo } from "react";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { PhantomWalletAdapter, SolflareWalletAdapter } from "@solana/wallet-adapter-wallets";
import { ThemeProvider } from "next-themes";
import { RPC_URL } from "@/lib/config";

export function Providers({ children }: { children: React.ReactNode }) {
  // Phantom + Solflare + any Wallet-Standard wallet (Backpack etc.) auto-register.
  const wallets = useMemo(() => [new PhantomWalletAdapter(), new SolflareWalletAdapter()], []);

  return (
    <ConnectionProvider endpoint={RPC_URL}>
      <WalletProvider wallets={wallets} autoConnect>
        <ThemeProvider attribute="class" defaultTheme="dark" forcedTheme="dark">
          {children}
        </ThemeProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
