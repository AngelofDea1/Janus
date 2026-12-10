import React from "react";
import Link from "next/link";
import Wordmark from "./Wordmark";
import FooterStatus from "./FooterStatus";
import CoinGeckoCredit from "./CoinGeckoCredit";
import { SITE } from "@/lib/config";

const ICONS: Record<string, string> = {
  X: "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z",
  Discord: "M20.317 4.37a19.8 19.8 0 0 0-4.885-1.515.07.07 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.3 18.3 0 0 0-5.487 0 12.6 12.6 0 0 0-.617-1.25.08.08 0 0 0-.079-.037A19.7 19.7 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.08.08 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.08.08 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.07.07 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.07.07 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.8 19.8 0 0 0 6.002-3.03.08.08 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.06.06 0 0 0-.031-.03M8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418m7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418",
  GitHub: "M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2 0-.4-.5-1.6.2-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.6.2 2.8.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.5.4.9 1.1.9 2.3v3.3c0 .3.1.7.8.6A12 12 0 0 0 12 .3",
};

const COLUMNS: { title: string; links: { name: string; href: string; external?: boolean }[] }[] = [
  { title: "Product", links: [{ name: "Trade", href: "/app" }, { name: "Portfolio", href: "/portfolio" }, { name: "Analytics", href: "/analytics" }, { name: "Ledger", href: "/ledger" }] },
  { title: "Protocol", links: [{ name: "Docs", href: "/docs" }, { name: "Governance", href: "/governance" }, { name: "Blog", href: "/blog" }, { name: "Source code", href: SITE.github, external: true }] },
  { title: "Legal", links: [{ name: "Terms", href: "/terms" }, { name: "Privacy", href: "/privacy" }, { name: "Risks", href: "/docs/overview#risks" }] },
];

/** Big-wordmark footer: about and live status, link columns, socials, then the wordmark and the legal line. */
export default function Footer() {
  return (
    <footer className="relative w-full mt-auto border-t border-borderLine overflow-hidden">
      <div className="max-w-5xl mx-auto px-6 pt-16 pb-8">
        <div className="grid gap-12 md:grid-cols-[1.2fr_2fr]">
          <div className="text-center md:text-left">
            <p className="font-heading font-bold text-lg">Market-neutral yield on Solana.</p>
            <p className="mt-2 text-sm text-muted leading-relaxed max-w-sm mx-auto md:mx-0">A stablecoin vault that earns funding on Solana perp DEXes, hedged with spot on Solana DEXes and priced with CoinGecko data.</p>
            <FooterStatus />
            <div className="mt-6 flex justify-center md:justify-start gap-2">
              {([["X", SITE.x], ["Discord", SITE.discord], ["GitHub", SITE.github]] as const).map(([n, href]) => (
                <a key={n} href={href} target="_blank" rel="noreferrer" aria-label={`Janus on ${n}`} className="w-11 h-11 rounded-full border border-borderLine flex items-center justify-center text-muted hover:text-foreground hover:bg-white/5 transition-colors">
                  <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4" aria-hidden><path d={ICONS[n]} /></svg>
                </a>
              ))}
            </div>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-3 gap-6 text-center md:text-left">
            {COLUMNS.map((c) => (
              <div key={c.title}>
                <h2 className="text-xs text-muted">{c.title}</h2>
                <ul className="mt-3 space-y-1">
                  {c.links.map((l) => (
                    <li key={l.name}>
                      {l.external
                        ? <a href={l.href} target="_blank" rel="noreferrer" className="inline-flex items-center min-h-10 text-sm text-foreground/85 hover:text-foreground transition-colors">{l.name}</a>
                        : <Link href={l.href} className="inline-flex items-center min-h-10 text-sm text-foreground/85 hover:text-foreground transition-colors">{l.name}</Link>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6" aria-hidden>
        <Wordmark className="w-full h-auto text-white/[0.06] select-none" />
      </div>

      <div className="border-t border-borderLine">
        <div className="max-w-5xl mx-auto px-6 py-6 flex flex-col md:flex-row items-center justify-between gap-3 text-xs text-muted text-center md:text-left">
          <span>© 2026 Janus. Runs on Solana devnet. Yield is variable, can be negative and is not guaranteed. Not financial advice.</span>
          <CoinGeckoCredit />
        </div>
      </div>
    </footer>
  );
}
