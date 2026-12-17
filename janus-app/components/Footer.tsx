import React from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import Wordmark from "./Wordmark";
import FooterStatus from "./FooterStatus";
import CoinGeckoCredit from "./CoinGeckoCredit";
import { SITE } from "@/lib/config";

const ICONS: Record<string, string> = {
  X: "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z",
  Discord: "M20.317 4.37a19.8 19.8 0 0 0-4.885-1.515.07.07 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.3 18.3 0 0 0-5.487 0 12.6 12.6 0 0 0-.617-1.25.08.08 0 0 0-.079-.037A19.7 19.7 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.08.08 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.08.08 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.07.07 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.07.07 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.8 19.8 0 0 0 6.002-3.03.08.08 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.06.06 0 0 0-.031-.03M8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418m7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418",
  GitHub: "M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2 0-.4-.5-1.6.2-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.6.2 2.8.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.5.4.9 1.1.9 2.3v3.3c0 .3.1.7.8.6A12 12 0 0 0 12 .3",
};

type FooterLink = { name: string; href: string; external?: boolean };
const COLUMNS: { title: string; links: FooterLink[] }[] = [
  { title: "Product", links: [{ name: "Trade", href: "/app" }, { name: "Portfolio", href: "/portfolio" }, { name: "Analytics", href: "/analytics" }, { name: "Ledger", href: "/ledger" }] },
  { title: "Protocol", links: [{ name: "Docs", href: "/docs" }, { name: "Governance", href: "/governance" }, { name: "Blog", href: "/blog" }, { name: "Source code", href: SITE.github, external: true }] },
  { title: "Legal", links: [{ name: "Terms", href: "/terms" }, { name: "Privacy", href: "/privacy" }, { name: "Risks", href: "/docs/overview#risks" }] },
];
const SOCIALS = [["X", SITE.x], ["Discord", SITE.discord], ["GitHub", SITE.github]] as const;

function FooterAnchor({ link, className }: { link: FooterLink; className: string }) {
  return link.external
    ? <a href={link.href} target="_blank" rel="noreferrer" className={className}>{link.name}</a>
    : <Link href={link.href} className={className}>{link.name}</Link>;
}

/** Footer: about and live status, link columns that fold on phones, socials and the legal line, then JANUS set edge to edge. */
export default function Footer() {
  return (
    <footer className="relative w-full mt-auto border-t border-borderLine overflow-hidden">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 pt-14 pb-10 sm:px-8 md:grid-cols-12 md:gap-12 md:pt-16 lg:px-10">
        <div className="md:col-span-5">
          <Link href="/" aria-label="Janus home" className="inline-flex min-h-11 items-center">
            <Wordmark className="h-5 w-auto text-foreground" />
          </Link>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted">A stablecoin vault that earns funding on Solana perp DEXes, hedged with spot on Solana DEXes and priced with CoinGecko data.</p>
          <FooterStatus />
        </div>

        <nav aria-label="Footer" className="hidden md:col-span-7 md:grid md:grid-cols-3 md:gap-8">
          {COLUMNS.map((c) => (
            <div key={c.title}>
              <h2 className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{c.title}</h2>
              <ul className="mt-4 space-y-1">
                {c.links.map((l) => (
                  <li key={l.name}><FooterAnchor link={l} className="inline-flex min-h-9 items-center text-sm text-foreground/80 transition-colors hover:text-foreground" /></li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        {/* phones: each column folds away; tap a heading to open it */}
        <nav aria-label="Footer" className="-mx-3 grid gap-1 md:hidden">
          {COLUMNS.map((c) => (
            <details key={c.title} className="group rounded-2xl open:bg-white/[0.03]">
              <summary className="flex h-14 cursor-pointer list-none items-center justify-between px-3 [&::-webkit-details-marker]:hidden">
                <span className="font-mono text-xs uppercase tracking-[0.14em] text-muted">{c.title}</span>
                <Plus className="size-4 text-muted transition-transform duration-300 group-open:rotate-45 motion-reduce:transition-none" strokeWidth={1.75} aria-hidden />
              </summary>
              <ul className="px-3 pb-2">
                {c.links.map((l) => (
                  <li key={l.name}><FooterAnchor link={l} className="flex min-h-11 items-center text-[15px] text-foreground/80" /></li>
                ))}
              </ul>
            </details>
          ))}
        </nav>
      </div>

      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 border-t border-borderLine px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-10">
        <div className="flex flex-col gap-1 text-xs text-muted sm:flex-row sm:items-center sm:gap-5">
          <span className="font-mono tabular-nums">© 2026 Janus · Solana devnet</span>
          <CoinGeckoCredit />
        </div>
        <div className="-ml-3 flex items-center gap-1 sm:ml-0 sm:-mr-3">
          {SOCIALS.map(([n, href]) => (
            <a key={n} href={href} target="_blank" rel="noreferrer" aria-label={`Janus on ${n}`} className="flex size-11 items-center justify-center rounded-full text-muted transition-colors hover:bg-white/5 hover:text-foreground">
              <svg viewBox="0 0 24 24" fill="currentColor" className="size-4" aria-hidden><path d={ICONS[n]} /></svg>
            </a>
          ))}
        </div>
      </div>

      {/* JANUS, set edge to edge at any screen width */}
      <svg aria-hidden viewBox="0 0 1000 205" preserveAspectRatio="xMidYMax meet" className="block w-full h-auto select-none pointer-events-none -mb-[1px]">
        <text x="500" y="226" textAnchor="middle" textLength="992" lengthAdjust="spacingAndGlyphs" fill="rgb(91 80 245 / 0.16)" style={{ fontFamily: '"Sora Variable", sans-serif', fontWeight: 800, fontSize: 290, letterSpacing: "-0.04em" }}>JANUS</text>
      </svg>
    </footer>
  );
}
