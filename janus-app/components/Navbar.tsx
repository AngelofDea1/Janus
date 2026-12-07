"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X, ArrowUpRight } from "lucide-react";
import JanusLogo from "./JanusLogo";
import ConnectWallet from "./ConnectWallet";

const LINKS = [
  { name: "Vault", path: "/app" },
  { name: "Portfolio", path: "/portfolio" },
  { name: "Analytics", path: "/analytics" },
  { name: "Ledger", path: "/ledger" },
  { name: "Governance", path: "/governance" },
  { name: "Docs", path: "/docs" },
];

export default function Navbar() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const isLanding = pathname === "/";

  useEffect(() => {
    const h = () => setScrolled(window.scrollY > 12);
    h();
    window.addEventListener("scroll", h, { passive: true });
    return () => window.removeEventListener("scroll", h);
  }, []);
  useEffect(() => setOpen(false), [pathname]);

  return (
    <>
      <div className="fixed top-3 sm:top-4 inset-x-0 z-50 px-3 sm:px-4 flex justify-center pointer-events-none">
        <header
          className={`pointer-events-auto w-full max-w-5xl rounded-full border transition-colors duration-300 ${
            scrolled ? "bg-background/85 backdrop-blur-xl border-borderLine" : "bg-transparent border-transparent"
          }`}
        >
          <div className="h-14 sm:h-16 pl-5 pr-2 sm:pr-3 flex items-center justify-between relative">
            <Link href="/" aria-label="Janus home" className="shrink-0">
              <JanusLogo className="h-5 sm:h-6 w-auto" />
            </Link>

            <nav className="hidden lg:flex items-center gap-0.5 absolute left-1/2 -translate-x-1/2">
              {LINKS.map((l) => {
                const active = pathname === l.path || (l.path !== "/" && pathname.startsWith(l.path + "/"));
                return (
                  <Link
                    key={l.name}
                    href={l.path}
                    className={`px-3 py-2 rounded-full text-sm font-medium transition-colors ${
                      active ? "bg-white/10 text-foreground" : "text-muted hover:text-foreground hover:bg-white/5"
                    }`}
                  >
                    {l.name}
                  </Link>
                );
              })}
            </nav>

            <div className="flex items-center gap-2">
              {isLanding ? (
                <Link
                  href="/app"
                  className="h-10 px-5 rounded-full bg-accent hover:bg-accentHover text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  Launch App <ArrowUpRight className="w-4 h-4" />
                </Link>
              ) : (
                <ConnectWallet />
              )}
              <button
                className="lg:hidden w-11 h-11 rounded-full flex items-center justify-center text-muted hover:text-foreground hover:bg-white/5"
                onClick={() => setOpen(!open)}
                aria-label="Menu"
              >
                {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </header>
      </div>

      {open && (
        <div className="fixed inset-0 z-40 bg-background pt-28 px-5 lg:hidden overflow-y-auto">
          <div className="flex flex-col items-center gap-1 text-center">
            {LINKS.map((l) => (
              <Link key={l.name} href={l.path} className="w-full py-3.5 text-2xl font-heading font-bold text-foreground/90 hover:text-muted">
                {l.name}
              </Link>
            ))}
            <div className="mt-8"><ConnectWallet /></div>
          </div>
        </div>
      )}
    </>
  );
}
