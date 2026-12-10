"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import * as Tabs from "@radix-ui/react-tabs";
import NumberFlow from "@number-flow/react";
import { ArrowUpRight, Loader2 } from "lucide-react";
import ConnectWallet from "@/components/ConnectWallet";
import { ASSETS, CIRCLE_FAUCET, HAS_FAUCET, faucetKind, type AssetSymbol } from "@/lib/config";
import { instructions, toBase } from "@/lib/vault";
import { useNow, useProtocol, useSend, useUserVault, useLogos } from "@/lib/hooks";
import { amount as fmt, duration, pct, usd } from "@/lib/format";
import TokenLogo from "@/components/TokenLogo";
import { Card, Notice, Row, Toggle } from "@/components/ui/kit";

const SYMBOLS = ["USDC", "USDT"] as const;
const COIN_IDS = { USDC: "usd-coin", USDT: "tether" } as const;

export default function TradePage() {
  const { connection } = useConnection();
  const { publicKey, connected } = useWallet();
  const [symbol, setSymbol] = useState<AssetSymbol>("USDC");
  const [mode, setMode] = useState<"deposit" | "withdraw">("deposit");
  const [input, setInput] = useState("");
  const protocol = useProtocol();
  const logos = useLogos(["usd-coin", "tether"]);
  const user = useUserVault(symbol);
  const { send, busy } = useSend();
  const now = useNow(1000);

  const a = ASSETS[symbol];
  const vault = protocol.data?.vaults.find((v) => v.symbol === symbol);
  const price = vault?.sharePrice ?? 1;
  const n = Number(input) || 0;
  const out = mode === "deposit" ? n / price : n * price;
  const max = mode === "deposit" ? user.data?.asset ?? null : user.data?.shares ?? null;
  const over = max !== null && n > max + 1e-9;
  const capLeft = vault ? Math.max(0, vault.cap - vault.tvl) : Infinity;
  const paused = protocol.data?.config.paused ?? false;
  const noSol = user.data !== null && user.data.sol < 0.003;
  const faucetWait = user.data ? Math.max(0, user.data.faucetAt - now) : 0;
  const circle = faucetKind(symbol) === "circle";
  const pending = user.data?.requests.filter((r) => !r.completed) ?? [];

  const cta = paused && mode === "deposit" ? "Deposits are paused"
    : noSol ? "Add devnet SOL for fees"
    : over ? (mode === "deposit" ? `Not enough ${symbol}` : `More ${a.share} than you hold`)
    : mode === "deposit" && n > capLeft ? "Above the vault cap"
    : n <= 0 ? "Enter an amount"
    : mode === "deposit" ? `Deposit ${symbol}` : "Request withdrawal";
  const disabled = n <= 0 || over || noSol || !!busy || (mode === "deposit" && (paused || n > capLeft));

  const submit = async () => {
    if (!publicKey) return;
    const sig = mode === "deposit"
      ? await send("Deposit", () => instructions.deposit(connection, publicKey, symbol, toBase(n, a.decimals)), `Deposited ${fmt(n)} ${symbol}`)
      : await send("Withdrawal request", () => instructions.requestWithdrawal(connection, publicKey, symbol, toBase(n, a.decimals)), `Withdrawal of ${fmt(out)} ${symbol} queued`);
    if (sig) { setInput(""); user.reload(); protocol.reload(); }
  };

  const claimFaucet = async () => {
    if (!publicKey) return;
    const sig = await send("Faucet", () => instructions.faucet(connection, publicKey, symbol), `10,000 test ${symbol} added to your wallet`);
    if (sig) user.reload();
  };

  return (
    <div className="flex-1 flex flex-col items-center px-4 pt-28 sm:pt-32 pb-20">
      <h1 className="font-heading font-extrabold text-4xl sm:text-5xl tracking-tight">Trade</h1>
      <p className="mt-3 text-muted text-center text-balance">Deposit stablecoins. The keeper earns the funding spread for you.</p>

      <div className="mt-8"><Toggle label="Vault asset" value={symbol} options={SYMBOLS} onChange={(s) => { setSymbol(s); setInput(""); }} icons={stableIcons(logos)} /></div>

      <Tabs.Root value={mode} onValueChange={(v) => { setMode(v as typeof mode); setInput(""); }}
        className="mt-5 w-full max-w-md rounded-3xl border border-borderLine bg-panel p-4 sm:p-5">
        <Tabs.List className="grid grid-cols-2 p-1 rounded-full bg-background border border-borderLine" aria-label="Action">
          {(["deposit", "withdraw"] as const).map((m) => (
            <Tabs.Trigger key={m} value={m} className="h-11 rounded-full text-sm font-semibold capitalize text-muted transition-colors hover:text-foreground data-[state=active]:bg-white/10 data-[state=active]:text-foreground">{m}</Tabs.Trigger>
          ))}
        </Tabs.List>
        <Tabs.Content value={mode} className="outline-none">

        <label className="mt-4 block rounded-2xl bg-background border border-borderLine p-4 focus-within:border-accent/60 transition-colors">
          <div className="flex justify-between gap-3 text-xs text-muted">
            <span>{mode === "deposit" ? `Amount (${symbol})` : `Amount (${a.share})`}</span>
            <span className="num">{connected ? (max === null ? "Loading…" : `${mode === "deposit" ? "Balance" : "Held"} ${fmt(max, 4)}`) : ""}</span>
          </div>
          <div className="mt-2 flex items-center gap-3">
            <input type="number" inputMode="decimal" min="0" step="any" placeholder="0.00" value={input} onChange={(e) => setInput(e.target.value)}
              aria-label="Amount" className="w-full min-w-0 bg-transparent text-3xl font-heading font-bold outline-none placeholder:text-muted/40 num" />
            {!!max && (
              <button type="button" onClick={() => setInput(String(Math.floor(max * 1e6) / 1e6))} className="h-11 px-4 shrink-0 text-xs font-semibold text-muted hover:text-foreground rounded-full border border-borderLine">Max</button>
            )}
          </div>
        </label>

        <dl className="mt-3 px-1 divide-y divide-borderLine">
          <Row k="You receive" v={<><NumberFlow value={out} format={{ maximumFractionDigits: 4 }} /> <span className="text-muted">{mode === "deposit" ? a.share : symbol}</span></>} />
          <Row k={`${a.share} price`} v={`${price.toFixed(6)} ${symbol}`} />
          {mode === "deposit"
            ? <Row k="Trailing APY" v={vault && vault.apyWindowDays > 0 ? `${pct(vault.apyPct)} over ${vault.apyWindowDays < 1 ? `${Math.round(vault.apyWindowDays * 24)}h` : `${vault.apyWindowDays.toFixed(1)}d`}` : "No harvests yet"} hint="What the keeper actually paid the vault, annualised. Variable." />
            : <Row k="Claimable after" v={vault ? duration(vault.withdrawalDelay * 1000) : "…"} />}
        </dl>

        <div className="mt-4">
          {!connected ? <ConnectWallet className="!w-full !h-12" /> : (
            <button onClick={submit} disabled={disabled} className="w-full h-12 rounded-full bg-accent hover:bg-accentHover disabled:opacity-40 disabled:hover:bg-accent text-white font-semibold transition-colors inline-flex items-center justify-center gap-2">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}{busy ? `${busy}…` : cta}
            </button>
          )}
        </div>
        {mode === "withdraw" && <p className="mt-3 text-xs text-muted text-center">Your {a.share} is burned now and the {symbol} is locked at today&apos;s price until you claim.</p>}
        </Tabs.Content>
      </Tabs.Root>

      {connected && HAS_FAUCET && (
        <Card className="mt-4 w-full max-w-md p-4 sm:p-5">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="font-semibold text-sm">{circle ? "Devnet USDC from Circle" : `Test ${symbol}`}</div>
              <div className="text-xs text-muted mt-0.5">{circle ? "Real devnet USDC from Circle's faucet. Pick Solana Devnet and paste your address." : faucetWait > 0 ? `Next claim in ${duration(faucetWait)}` : "10,000 every 6 hours from the program faucet"}</div>
            </div>
            {circle
              ? <a href={CIRCLE_FAUCET} target="_blank" rel="noreferrer" onClick={() => publicKey && navigator.clipboard?.writeText(publicKey.toBase58()).catch(() => {})} className="h-11 px-5 shrink-0 rounded-full border border-white/20 hover:bg-white/5 text-sm font-semibold inline-flex items-center gap-1 transition-colors">Get USDC <ArrowUpRight className="w-4 h-4" /></a>
              : <button onClick={claimFaucet} disabled={!!busy || faucetWait > 0 || noSol} className="h-11 px-5 shrink-0 rounded-full border border-white/20 hover:bg-white/5 disabled:opacity-40 text-sm font-semibold transition-colors">Claim</button>}
          </div>
          {noSol && (
            <div className="mt-4 pt-4 border-t border-borderLine flex items-center justify-between gap-4 text-sm">
              <span className="text-muted">You need devnet SOL for fees</span>
              <a href={`https://faucet.solana.com/?address=${publicKey?.toBase58() ?? ""}`} target="_blank" rel="noreferrer" className="h-11 px-4 inline-flex items-center gap-1 font-semibold hover:text-foreground text-foreground/90">Get SOL <ArrowUpRight className="w-4 h-4" /></a>
            </div>
          )}
        </Card>
      )}

      <div className="mt-6 flex flex-col items-center gap-3 text-sm">
        {pending.length > 0 && <Link href="/portfolio" className="h-11 px-5 rounded-full border border-borderLine inline-flex items-center hover:bg-white/5">{pending.length} withdrawal{pending.length > 1 ? "s" : ""} in your queue</Link>}
        {paused && <Notice>The vault is paused. Withdrawals and claims still work.</Notice>}
        {vault && <p className="text-xs text-muted num">Vault TVL {usd(vault.tvl)} · Cap {usd(vault.cap, 0)}</p>}
        {protocol.error && !protocol.data && <Notice>Vault data is unavailable right now. Your wallet balances still load from Solana.</Notice>}
        {user.error && <Notice>{user.error}</Notice>}
        <Link href="/analytics" className="h-11 px-3 inline-flex items-center gap-1 text-muted hover:text-foreground transition-colors">See where the yield comes from <ArrowUpRight className="w-4 h-4" /></Link>
      </div>
    </div>
  );
}

function stableIcons(logos: Record<string, { image: string }>) {
  return Object.fromEntries(SYMBOLS.map((s) => [s, <TokenLogo key={s} src={logos[COIN_IDS[s]]?.image} label={s} size={20} />])) as Record<(typeof SYMBOLS)[number], React.ReactNode>;
}
