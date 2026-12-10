"use client";

import React from "react";
import { ArrowUpRight, Check } from "lucide-react";
import { Card, ErrorState, PageHeader, PageShell, Row, SectionTitle, Skeleton, StatCell, StatRow } from "@/components/ui/kit";
import TokenLogo from "@/components/TokenLogo";
import { useLedger, useLogos, useProtocol } from "@/lib/hooks";
import { explorerAddr, explorerTx, PROGRAM_ID, shortAddr } from "@/lib/config";
import { amount, duration, timeAgo, usd } from "@/lib/format";

const ROADMAP = [
  { done: true, t: "Program deployed on Solana devnet" },
  { done: true, t: "Keeper limited to harvests; cannot move user funds" },
  { done: true, t: "Pause leaves withdrawals and claims working" },
  { done: false, t: "Admin moved to a Squads multisig with a 24h timelock" },
  { done: false, t: "Upgrade authority moved to the multisig" },
  { done: false, t: "External audit and public bug bounty before mainnet" },
];

export default function GovernancePage() {
  const { data, error, reload } = useProtocol();
  const admin = useLedger({ kind: "AdminAction" });
  const logos = useLogos(["usd-coin", "tether"]);

  return (
    <PageShell wide>
      <PageHeader title="Governance" sub="Who controls Janus, read live from the program. Nothing on this page is a sample." />
      {!data ? (error ? <Card><ErrorState text={error} onRetry={reload} /></Card> : <Skeleton className="h-64 rounded-3xl" />) : (
        <>
          <StatRow cols={3}>
            <StatCell label="Status" value={data.config.paused ? "Paused" : "Live"} />
            <StatCell label="Insurance cut" value={`${data.config.insuranceFeeBps / 100}%`} hint="of each harvest" />
            <StatCell label="Insurance fund" value={usd(data.insurance)} />
          </StatRow>

          <SectionTitle>Roles</SectionTitle>
          <Card className="px-5 py-2">
            <dl className="divide-y divide-borderLine">
              <Row k="Program" v={<Addr a={PROGRAM_ID.toBase58()} />} />
              <Row k="Admin" v={<Addr a={data.config.admin} />} hint="Can pause, change the keeper, fee, cap and delay" />
              <Row k="Keeper" v={<Addr a={data.config.keeper} />} hint="Can only call harvest_yield" />
            </dl>
          </Card>
          <p className="mt-3 text-xs text-muted text-center">On devnet the admin is a single key. It moves to a Squads multisig before mainnet.</p>

          <SectionTitle>Vault parameters</SectionTitle>
          <div className="grid sm:grid-cols-2 gap-3">
            {data.vaults.map((v) => (
              <Card key={v.symbol} className="px-5 py-2">
                <div className="pt-3 pb-1 font-heading font-bold flex items-center gap-2"><TokenLogo src={logos[v.symbol === "USDC" ? "usd-coin" : "tether"]?.image} label={v.symbol} size={22} />{v.symbol} vault</div>
                <dl className="divide-y divide-borderLine">
                  <Row k="Deposit cap" v={`${amount(v.cap, 0)} ${v.symbol}`} />
                  <Row k="Withdrawal delay" v={duration(v.withdrawalDelay * 1000)} />
                  <Row k="Pending withdrawals" v={`${amount(v.pending)} ${v.symbol}`} />
                  <Row k="Insurance account" v={<Addr a={v.insuranceTokens} />} />
                  <Row k="Insurance balance" v={`${amount(v.insuranceBalance, 4)} ${v.symbol}`} />
                </dl>
              </Card>
            ))}
          </div>

          <SectionTitle>Path to mainnet</SectionTitle>
          <Card className="p-5">
            <ul className="space-y-3">
              {ROADMAP.map((r) => (
                <li key={r.t} className="flex gap-3 text-sm">
                  <span className={`w-5 h-5 rounded-full shrink-0 flex items-center justify-center ${r.done ? "bg-accent text-white" : "border border-borderLine"}`} aria-label={r.done ? "Done" : "Not yet"}>
                    {r.done && <Check className="w-3 h-3" />}
                  </span>
                  <span className={r.done ? "" : "text-muted"}>{r.t}</span>
                </li>
              ))}
            </ul>
          </Card>

          <SectionTitle>Admin actions</SectionTitle>
          <Card className="overflow-hidden">
            {!admin.data ? <div className="p-5"><Skeleton className="h-12" /></div> : admin.data.events.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted text-center">No admin actions in recent history.</p>
            ) : admin.data.events.map((e) => (
              <a key={e.sig} href={explorerTx(e.sig)} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-4 px-5 py-4 border-b last:border-b-0 border-borderLine text-sm hover:bg-white/[0.02]">
                <span>{e.kind === "AdminAction" ? e.action : e.kind}</span>
                <span className="flex items-center gap-2 text-muted num">{timeAgo(e.ts)} <ArrowUpRight className="w-4 h-4" /></span>
              </a>
            ))}
          </Card>
        </>
      )}
    </PageShell>
  );
}

const Addr = ({ a }: { a: string }) => (
  <a href={explorerAddr(a)} target="_blank" rel="noreferrer" className="addr inline-flex items-center gap-1 hover:text-foreground text-foreground/90">
    {shortAddr(a, 6)} <ArrowUpRight className="w-3.5 h-3.5 text-muted" />
  </a>
);
