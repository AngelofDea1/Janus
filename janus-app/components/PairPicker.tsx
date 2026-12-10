"use client";

import React, { useMemo, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Check, ChevronDown, Search } from "lucide-react";
import TokenLogo from "./TokenLogo";
import type { Market } from "@/lib/hooks";
import { signedPct } from "@/lib/format";

type Opp = Market["opportunities"][number];

const legs = (o: Opp) => `Short ${o.short.venue.name} · long ${o.long ? o.long.venue.name : `${o.spot?.dex} spot`}`;

/** Searchable pair menu with token logos, net APR and status, in place of a native select. */
export default function PairPicker({ m, value, onChange }: { m: Market; value: Opp; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const s = q.trim().toUpperCase();
    return m.opportunities.filter((o) => !s || o.asset.includes(s) || (m.tokens[o.asset]?.name ?? "").toUpperCase().includes(s)).slice(0, 60);
  }, [m, q]);
  const tok = m.tokens[value.asset];

  return (
    <Popover.Root open={open} onOpenChange={(v) => { setOpen(v); if (!v) setQ(""); }}>
      <Popover.Trigger asChild>
        <button aria-haspopup="listbox" className="mt-2 w-full h-14 px-3 rounded-2xl bg-background border border-borderLine hover:border-white/20 data-[state=open]:border-accent/60 flex items-center gap-3 text-left transition-colors">
          <TokenLogo src={tok?.image} label={value.asset} kind={tok?.kind} size={30} />
          <span id="pair-value" className="min-w-0 flex-1">
            <span className="block font-semibold leading-tight">{value.asset}</span>
            <span className="block text-xs text-muted truncate">{legs(value)}</span>
          </span>
          <span className="text-sm font-semibold num">{signedPct(value.netAprPct, 1)}</span>
          <ChevronDown className="w-4 h-4 text-muted transition-transform [[data-state=open]_&]:rotate-180" aria-hidden />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={8} collisionPadding={12}
          className="z-50 w-[var(--radix-popover-trigger-width)] min-w-[280px] rounded-2xl border border-borderLine bg-panel shadow-2xl overflow-hidden data-[state=open]:animate-[pop_160ms_ease-out] motion-reduce:animate-none origin-[var(--radix-popover-content-transform-origin)]">
          <label className="flex items-center gap-2 h-12 px-4 border-b border-borderLine">
            <Search className="w-4 h-4 text-muted shrink-0" aria-hidden />
            <span className="sr-only">Search pairs</span>
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a token" className="w-full bg-transparent outline-none focus-visible:outline-none text-sm placeholder:text-muted/60" />
          </label>
          <div role="listbox" aria-label="Pairs" className="max-h-80 overflow-y-auto overscroll-contain py-1">
            {list.length === 0 ? <p className="px-4 py-6 text-center text-sm text-muted">No pair matches</p> : list.map((o) => {
              const t = m.tokens[o.asset];
              const sel = o.id === value.id;
              return (
                <button key={o.id} role="option" aria-selected={sel} onClick={() => { onChange(o.id); setOpen(false); setQ(""); }}
                  className={`w-full min-h-14 px-4 py-2 flex items-center gap-3 text-left transition-colors ${sel ? "bg-white/[0.06]" : "hover:bg-white/[0.04]"}`}>
                  <TokenLogo src={t?.image} label={o.asset} kind={t?.kind} size={26} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{o.asset}</span>
                    <span className="block text-xs text-muted truncate">{legs(o)}</span>
                  </span>
                  <span className="text-right shrink-0">
                    <span className={`block text-sm font-semibold num ${o.tradable ? "" : "text-muted"}`}>{signedPct(o.netAprPct, 1)}</span>
                    <span className="block text-[11px] text-muted">{!o.tradable ? "blocked" : o.verified ? "passes" : "watch only"}</span>
                  </span>
                  <Check className={`w-4 h-4 shrink-0 ${sel ? "text-foreground" : "opacity-0"}`} aria-hidden />
                </button>
              );
            })}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
