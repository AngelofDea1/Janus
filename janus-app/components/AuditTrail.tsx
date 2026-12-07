"use client";

import React from "react";
import { useJanusActivity, EVENT_LABELS, JanusEvent } from "@/hooks/useJanusActivity";
import { getExplorerUrl } from "@/lib/solanaClient";

function AuditLogRow({ ev }: { ev: JanusEvent }) {
 const date = new Date(ev.blockTime * 1000);
 return (
 <tr className="hover:bg-slate-50/50 dark:hover:bg-slate-900/10 transition-colors border-b border-borderLine last:border-0">
 <td className="py-4 pr-4 text-sm font-medium text-foreground">
 <a href={getExplorerUrl(ev.signature)} target="_blank" rel="noreferrer" className="font-mono hover:underline">
 {ev.signature.slice(0, 8)}
 </a>
 </td>
 <td className="py-4 pr-4 text-sm text-slate-500">
 {EVENT_LABELS[ev.name] || ev.name}{ev.name === "AdminAction" && ev.data.action ? `: ${ev.data.action}` : ""}
 </td>
 <td className="py-4 pr-4 text-sm font-mono text-slate-500">
 {ev.actor ? `${ev.actor.slice(0, 4)}...${ev.actor.slice(-4)}` : "N/A"}
 </td>
 <td className="py-4 pr-4 text-sm text-foreground">
 {ev.amount > 0 ? (
 <span>{ev.amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} <span className="text-xs text-slate-500">{ev.asset ?? ""}</span></span>
 ) : (
 <span className="text-slate-400 text-xs italic">N/A</span>
 )}
 </td>
 <td className="py-4 text-right text-sm text-slate-500">
 {date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', month: 'short', day: 'numeric' })}
 </td>
 </tr>
 );
}

export default function AuditTrail() {
 const { events, loading } = useJanusActivity(20);
 const latest = events.slice(0, 10);

 return (
 <div className="space-y-8">
 
 <div className="flex flex-col sm:flex-row justify-between sm:items-baseline gap-4 mb-2">
 <div>
 <h3 className="font-heading font-medium text-xl text-foreground mb-1">
 On-Chain Compliance Audit Trail
 </h3>
 <p className="text-sm text-slate-500">
 Complete, immutable record of all verified vault parameter adjustments, deposits, and harvests.
 </p>
 </div>
 </div>

 <div className="overflow-x-auto">
 <table className="w-full text-left text-sm">
 <thead>
 <tr className="border-b border-borderLine text-xs font-medium uppercase tracking-widest text-slate-500">
 <th className="pb-3 pr-4">Tx</th>
 <th className="pb-3 pr-4">Action Event</th>
 <th className="pb-3 pr-4">Authorized Actor</th>
 <th className="pb-3 pr-4">Volume / Amount</th>
 <th className="pb-3 text-right">Verified Timestamp</th>
 </tr>
 </thead>
 <tbody>
 {latest.length > 0 ? (
 latest.map((ev, i) => (
 <AuditLogRow key={`${ev.signature}-${i}`} ev={ev} />
 ))
 ) : (
 <tr>
 <td colSpan={5} className="py-8 text-center text-sm text-slate-500 italic">
 {loading ? "Loading on-chain activity..." : "No on-chain activity yet."}
 </td>
 </tr>
 )}
 </tbody>
 </table>
 </div>
 </div>
 );
}
