"use client";
import React from "react";
import * as Tabs from "@radix-ui/react-tabs";

export function PageShell({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  return <div className={`flex-1 w-full mx-auto px-4 sm:px-6 pt-28 sm:pt-32 pb-24 ${wide ? "max-w-5xl" : "max-w-3xl"}`}>{children}</div>;
}

export function PageHeader({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <header className="text-center mb-10">
      <h1 className="font-heading font-extrabold text-4xl sm:text-5xl tracking-tight">{title}</h1>
      {sub && <p className="mt-3 text-muted max-w-md mx-auto text-balance">{sub}</p>}
      {children}
    </header>
  );
}

export const Card = ({ className = "", children }: { className?: string; children: React.ReactNode }) => (
  <div className={`rounded-3xl border border-borderLine bg-panel ${className}`}>{children}</div>
);

export function StatCell({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="px-4 py-5 text-center min-w-0">
      <div className="font-heading font-bold text-xl sm:text-2xl num truncate">{value}</div>
      <div className="mt-1 text-xs text-muted">{label}</div>
      {hint && <div className="mt-0.5 text-[11px] text-muted/70">{hint}</div>}
    </div>
  );
}

export const StatRow = ({ children, cols = 3 }: { children: React.ReactNode; cols?: 2 | 3 | 4 }) => (
  <Card className={`grid divide-borderLine ${cols === 4 ? "grid-cols-2 sm:grid-cols-4 [&>*:nth-child(-n+2)]:border-b sm:[&>*:nth-child(-n+2)]:border-b-0 [&>*:nth-child(odd)]:border-r sm:[&>*]:border-r sm:[&>*:last-child]:border-r-0" : cols === 3 ? "grid-cols-3 divide-x" : "grid-cols-2 divide-x"} [&>*]:border-borderLine`}>
    {children}
  </Card>
);

export const SectionTitle = ({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) => (
  <div className="flex items-end justify-between gap-4 mb-4 mt-12 first:mt-0">
    <h2 className="font-heading font-bold text-xl">{children}</h2>
    {right}
  </div>
);

export const Notice = ({ children }: { children: React.ReactNode }) => (
  <p className="mx-auto w-fit max-w-full text-xs text-muted border border-borderLine rounded-2xl px-3.5 py-1.5 text-center">{children}</p>
);

export const Skeleton = ({ className = "h-12" }: { className?: string }) => <div className={`rounded-xl bg-white/5 animate-pulse ${className}`} />;

export function Empty({ title, body, action }: { title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="py-14 px-6 text-center">
      <div className="font-heading font-bold">{title}</div>
      {body && <p className="mt-1.5 text-sm text-muted max-w-xs mx-auto">{body}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export const btnPrimary =
  "inline-flex items-center justify-center gap-2 h-12 px-7 rounded-full bg-accent hover:bg-accentHover disabled:opacity-40 disabled:hover:bg-accent text-white font-semibold transition-colors";
export const btnGhost =
  "inline-flex items-center justify-center gap-2 h-12 px-7 rounded-full border border-white/20 hover:bg-white/5 font-semibold transition-colors";

/** Segmented tabs: keyboard + screen-reader friendly via Radix. */
export function Segmented({ value, onValueChange, items, children }: {
  value: string; onValueChange: (v: string) => void; items: { value: string; label: string }[]; children: React.ReactNode;
}) {
  return (
    <Tabs.Root value={value} onValueChange={onValueChange}>
      <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 mb-6">
        <Tabs.List className="mx-auto w-fit flex p-1 rounded-full bg-panel border border-borderLine">
          {items.map((i) => (
            <Tabs.Trigger key={i.value} value={i.value}
              className="h-10 px-3 sm:px-5 rounded-full text-sm font-semibold whitespace-nowrap text-muted transition-colors hover:text-foreground data-[state=active]:bg-white/10 data-[state=active]:text-foreground">
              {i.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
      </div>
      {children}
    </Tabs.Root>
  );
}
export const TabPanel = Tabs.Content;

export function ErrorState({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div className="py-10 px-6 text-center">
      <div className="font-heading font-bold">Could not load this</div>
      <p className="mt-1.5 text-sm text-muted max-w-sm mx-auto">{text}</p>
      {onRetry && <button onClick={onRetry} className={`${btnGhost} !h-11 mt-5`}>Try again</button>}
    </div>
  );
}

/** Two-option pill switch used for the USDC / USDT vault. */
export function Toggle<T extends string>({ value, options, onChange, label }: { value: T; options: readonly T[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex p-1 rounded-full bg-panel border border-borderLine">
      {options.map((o) => (
        <button key={o} role="radio" aria-checked={o === value} onClick={() => onChange(o)}
          className={`h-10 min-w-20 px-4 rounded-full text-sm font-semibold transition-colors ${o === value ? "bg-white/10 text-foreground" : "text-muted hover:text-foreground"}`}>
          {o}
        </button>
      ))}
    </div>
  );
}

export function Row({ k, v, hint }: { k: React.ReactNode; v: React.ReactNode; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-sm text-muted" title={hint}>{k}</dt>
      <dd className="text-sm font-medium num text-right min-w-0 truncate">{v}</dd>
    </div>
  );
}
