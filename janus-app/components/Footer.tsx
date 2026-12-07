import React from "react";
import Link from "next/link";
import JanusLogo from "./JanusLogo";

const X = "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z";

export default function Footer() {
  return (
    <footer className="w-full border-t border-borderLine mt-auto">
      <div className="max-w-5xl mx-auto px-6 py-12 flex flex-col items-center gap-6 text-center">
        <JanusLogo className="h-5 w-auto opacity-80" />
        <nav className="flex flex-wrap justify-center gap-x-7 gap-y-2 text-sm text-muted">
          {[["Vault", "/app"], ["Portfolio", "/portfolio"], ["Analytics", "/analytics"], ["Ledger", "/ledger"], ["Governance", "/governance"], ["Docs", "/docs"], ["Blog", "/blog"], ["Terms", "/terms"], ["Privacy", "/privacy"]].map(([n, p]) => (
            <Link key={n} href={p} className="hover:text-foreground transition-colors">{n}</Link>
          ))}
        </nav>
        <a href="https://x.com/janusprotocol_" target="_blank" rel="noreferrer" aria-label="X" className="w-10 h-10 rounded-full border border-borderLine flex items-center justify-center text-muted hover:text-foreground hover:bg-white/5 transition-colors">
          <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4"><path d={X} /></svg>
        </a>
        <p className="text-xs text-muted/70 max-w-md">
          Janus runs on Solana. Yield is variable and not guaranteed; smart contracts carry risk. Not financial advice.
        </p>
      </div>
    </footer>
  );
}
