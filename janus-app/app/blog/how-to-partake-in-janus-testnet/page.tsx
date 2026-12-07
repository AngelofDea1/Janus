"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, ExternalLink, ArrowRight } from "lucide-react";

export default function BlogPost() {
  return (
    <div className="min-h-screen bg-background pt-32 pb-24 px-6 flex justify-center">
      {/* Abstract Background Elements */}
      <div className="absolute top-[10%] left-[10%] w-[30%] h-[40%] rounded-full bg-accent/5 dark:bg-accent/10 blur-[130px] pointer-events-none" />
      <div className="absolute bottom-[20%] right-[10%] w-[40%] h-[30%] rounded-full bg-violet-500/5 dark:bg-violet-500/10 blur-[100px] pointer-events-none" />

      <div className="relative z-10 max-w-3xl w-full">
        <Link href="/blog" className="inline-flex items-center gap-2 text-slate-500 hover:text-foreground transition-colors mb-10 text-sm font-semibold">
          <ArrowLeft className="w-4 h-4" /> Back to Blog
        </Link>

        <article className="bg-panel border border-borderLine rounded-[32px] p-8 md:p-12 shadow-premium dark:shadow-premium-dark backdrop-blur-xl">
          <header className="mb-12 border-b border-borderLine pb-8">
            <h1 className="text-4xl md:text-5xl font-extrabold font-heading tracking-tighter mb-6 text-foreground leading-tight">
              How to Partake in Janus Testnet: A Complete Guide
            </h1>
            <div className="flex items-center gap-4 text-sm font-mono text-slate-500">
              <span>June 2026</span>
              <span>•</span>
              <span>4 min read</span>
            </div>
          </header>

          <div className="space-y-10 text-slate-600 dark:text-slate-300 leading-relaxed text-lg">
            <p>
              Welcome to the Janus Protocol Devnet! Janus is designed to bring delta-neutral, automated arbitrage yield to Solana using non-custodial Anchor vaults. In this guide, we'll walk you through exactly how to get Devnet tokens, connect your Solana wallet, and start compounding yields entirely risk-free.
            </p>

            {/* Step 1 */}
            <section>
              <h2 className="text-2xl font-bold font-heading text-foreground mb-4">Step 1: Set Up Your Wallet for Solana Devnet</h2>
              <p className="mb-4">
                Before you can interact with Janus, you need a Solana wallet (like Phantom, Solflare, or Backpack) switched to <strong>Solana Devnet</strong>.
              </p>
              <ul className="list-disc list-inside space-y-2 mb-6 ml-2 text-base text-slate-500">
                <li><strong>Network:</strong> Solana Devnet</li>
                <li><strong>RPC URL:</strong> https://api.devnet.solana.com</li>
                <li><strong>Gas Token:</strong> Native SOL</li>
                <li><strong>Vault Program:</strong> CgTXDuvfZCacfQYeMrawpSpbUDJ8wmrJerUneEXLyMLq</li>
              </ul>
              
              <div className="w-full rounded-2xl overflow-hidden border border-borderLine mb-2 shadow-sm">
                <Image
                  src="/blog/step1-add-network.png"
                  alt="Solana wallet switched to Devnet"
                  width={1280}
                  height={720}
                  className="w-full h-auto"
                />
              </div>
            </section>

            {/* Step 2 */}
            <section>
              <h2 className="text-2xl font-bold font-heading text-foreground mb-4">Step 2: Claim Devnet SOL &amp; Testnet USDC</h2>
              <p className="mb-4">
                Janus vaults currently support SPL-USDC and SPL-USDT on Solana Devnet. First grab a small amount of Devnet SOL for gas, then mint testnet USDC using the Circle Faucet (select Solana Devnet) or the in-app Devnet faucet.
              </p>
              <a 
                href="https://faucet.circle.com/" 
                target="_blank" 
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 bg-accent/10 text-accent rounded-lg font-medium hover:bg-accent/20 transition-colors mb-6"
              >
                Go to Circle Faucet (Solana Devnet) <ExternalLink className="w-4 h-4" />
              </a>
              <p className="mb-4 text-base">
                Simply paste your wallet address, select the network, and hit "Send Me Tokens". Wait a few seconds for the transaction to confirm.
              </p>

              <div className="w-full rounded-2xl overflow-hidden border border-borderLine mb-2 shadow-sm">
                <Image
                  src="/blog/step2-faucet.png"
                  alt="Circle Testnet Faucet showing USDC on Solana Devnet"
                  width={1280}
                  height={720}
                  className="w-full h-auto"
                />
              </div>
            </section>

            {/* Step 3 */}
            <section>
              <h2 className="text-2xl font-bold font-heading text-foreground mb-4">Step 3: Connect and Deposit</h2>
              <p className="mb-4">
                Now that your wallet is funded, head over to the <Link href="/app" className="text-accent hover:underline">Janus Trade application</Link>. Click the "Connect Wallet" button in the top right corner.
              </p>
              <p className="mb-6">
                Once connected, navigate to the vault of your choice (e.g., USDC Delta-Neutral Vault). Enter the amount you wish to deposit, and click the Deposit button. You will be prompted to sign the Solana transaction in your wallet.
              </p>

              <div className="w-full rounded-2xl overflow-hidden border border-borderLine mb-2 shadow-sm">
                <Image
                  src="/blog/step3-deposit.png"
                  alt="Solana wallet transaction request confirming a Janus deposit"
                  width={1280}
                  height={720}
                  className="w-full h-auto"
                />
              </div>
            </section>

            {/* Step 4 */}
            <section>
              <h2 className="text-2xl font-bold font-heading text-foreground mb-4">Step 4: Watch Your Yield Grow</h2>
              <p className="mb-4">
                That's it! Once your stablecoins are in the vault, you will receive vault share tokens (jUSDC/jUSDT) representing your stake in the pool. 
              </p>
              <p className="mb-4 text-base text-slate-500">
                Behind the scenes, our automated keeper bots continuously scan Solana perpetual and spot venues (Drift, Jupiter Perps, Flash Trade, Zeta, Adrena, Mango, Raydium, Orca, Meteora) alongside CoinGecko derivatives benchmarks for funding rate spreads. When a profitable spread is found, the protocol executes a delta-neutral hedge on Solana Devnet and compounds the yield directly back into your vault.
              </p>
              <p className="mb-6">
                You can monitor your growing balance in real-time by visiting the <Link href="/portfolio" className="text-accent hover:underline">Portfolio</Link> tab, or see the protocol's live trades on the <Link href="/ledger" className="text-accent hover:underline">Relayer Ledger</Link>.
              </p>
            </section>

            <div className="mt-12 pt-8 border-t border-borderLine text-center">
              <h3 className="text-xl font-bold text-foreground mb-4">Ready to start?</h3>
              <Link href="/app">
                <button className="group inline-flex items-center gap-2 px-6 py-3 bg-foreground text-background font-bold text-sm rounded-xl transition-all duration-200 cursor-pointer shadow-[0_4px_0_rgba(0,0,0,0.2)] dark:shadow-[0_4px_0_rgba(255,255,255,0.2)] active:translate-y-[4px] active:shadow-none hover:opacity-90">
                  Launch App
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </button>
              </Link>
            </div>

          </div>
        </article>
      </div>
    </div>
  );
}
