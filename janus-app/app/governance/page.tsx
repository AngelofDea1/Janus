"use client";

import React, { useMemo, useState } from "react";
import { Check } from "lucide-react";
import { compactUsd, timeAgo, usd } from "@/lib/format";
import { useStats } from "@/lib/hooks";
import { sampleAudit, sampleProposals } from "@/lib/sample-data";
import { Card, Notice, PageHeader, PageShell, SectionTitle, Segmented, StatCell, StatRow, TabPanel } from "@/components/ui/kit";

const PARAMS = [
  ["Admin", "5-of-9 Squads multisig"],
  ["Timelock", "24 hours on parameter changes"],
  ["Withdrawal delay", "48 hours"],
  ["Performance fee", "5% of profit, to insurance"],
  ["TVL cap", "10M USDC during beta"],
  ["Keeper", "Hot key, can only report executions"],
];

const STATUS: Record<string, string> = { pending: "Collecting approvals", queued: "In timelock", executed: "Executed" };

export default function GovernancePage() {
  const stats = useStats();
  const [tab, setTab] = useState("overview");
  const props = useMemo(() => sampleProposals, []);
  const audit = useMemo(() => sampleAudit, []);
  const fund = stats?.insuranceFund ?? 0, tvl = stats?.tvl ?? 0;

  return (
    <PageShell wide>
      <PageHeader title="Governance" sub="Who can change what, how exits work and what protects depositors." />
      <div className="mb-6"><Notice>Preview data until the Squads multisig and program are live</Notice></div>

      <Segmented value={tab} onValueChange={setTab} items={[
        { value: "overview", label: "Overview" }, { value: "insurance", label: "Insurance" },
        { value: "withdrawals", label: "Withdrawals" }, { value: "audit", label: "Audit" },
      ]}>
        <TabPanel value="overview">
          <Card className="overflow-hidden">
            {PARAMS.map(([k, v]) => (
              <div key={k} className="flex flex-col sm:flex-row sm:justify-between gap-1 px-5 py-4 border-b last:border-b-0 border-borderLine text-sm">
                <span className="text-muted">{k}</span><span className="font-semibold sm:text-right">{v}</span>
              </div>
            ))}
          </Card>
          <SectionTitle>Proposals</SectionTitle>
          <div className="space-y-3">
            {props.map((p) => (
              <Card key={p.id} className="p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-xs text-muted">Proposal #{p.id}</div>
                    <div className="mt-1 font-heading font-bold">{p.type}</div>
                    <div className="text-sm text-muted mt-0.5">{p.detail}</div>
                  </div>
                  <span className="shrink-0 text-xs font-semibold rounded-full border border-borderLine px-3 py-1.5 inline-flex items-center gap-1.5">
                    {p.status === "executed" && <Check className="w-3.5 h-3.5" />}{STATUS[p.status]}
                  </span>
                </div>
                <div className="mt-4 flex items-center gap-3 text-xs text-muted">
                  <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden"><div className="h-full bg-accent" style={{ width: `${(p.approvals / p.needed) * 100}%` }} /></div>
                  <span className="num">{p.approvals}/{p.needed} approvals</span>
                </div>
              </Card>
            ))}
          </div>
        </TabPanel>

        <TabPanel value="insurance">
          <StatRow cols={3}>
            <StatCell label="Fund balance" value={usd(fund, 0)} />
            <StatCell label="Vault TVL" value={compactUsd(tvl)} />
            <StatCell label="Coverage" value={tvl ? `${((fund / tvl) * 100).toFixed(1)}%` : "—"} />
          </StatRow>
          <Card className="mt-4 p-6 text-sm text-muted leading-relaxed text-center">
            5% of every profitable execution is moved into a program-owned USDC account. If an execution loses money, the fund pays first, and depositors only absorb what is left.
          </Card>
        </TabPanel>

        <TabPanel value="withdrawals">
          <StatRow cols={3}>
            <StatCell label="Delay" value="48h" />
            <StatCell label="Pending requests" value="3" />
            <StatCell label="Pending value" value={usd(12400, 0)} />
          </StatRow>
          <Card className="mt-4 p-6 text-sm text-muted leading-relaxed text-center">
            Exits are queued on-chain. After 48 hours you claim USDC at the vault price on the day you claim, so late exits share the same profit and loss as everyone else. The delay stops a run on the vault from forcing the hedge to unwind at bad prices.
          </Card>
        </TabPanel>

        <TabPanel value="audit">
          <Card className="overflow-hidden">
            <div className="hidden sm:grid grid-cols-[1.4fr_1fr_1fr_.8fr] gap-3 px-5 py-3 text-xs text-muted border-b border-borderLine">
              <span>Event</span><span>Actor</span><span className="text-right">Amount</span><span className="text-right">When</span>
            </div>
            {audit.map((a) => (
              <div key={a.id}
                className="grid grid-cols-2 sm:grid-cols-[1.4fr_1fr_1fr_.8fr] gap-x-3 gap-y-1 px-5 py-4 border-b last:border-b-0 border-borderLine text-sm items-center">
                <span className="font-semibold">{a.event}</span>
                <span className="text-muted text-right sm:text-left">{a.actor}</span>
                <span className="num sm:text-right">{a.amount ? usd(a.amount) : "—"}</span>
                <span className="text-xs text-muted num text-right">{timeAgo(a.ts)}</span>
              </div>
            ))}
          </Card>
          <p className="mt-3 text-center text-[11px] text-muted/70">Every row links to its Solana transaction once the program is live.</p>
        </TabPanel>
      </Segmented>
    </PageShell>
  );
}
