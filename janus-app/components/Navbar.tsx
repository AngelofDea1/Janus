"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Menu as MenuIcon, X, ArrowUpRight, ChevronDown } from "lucide-react";
import JanusLogo from "./JanusLogo";
import ConnectWallet from "./ConnectWallet";
import { CLUSTER } from "@/lib/config";
import { NAV, MORE } from "@/lib/nav";

export default function Navbar() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const isLanding = pathname === "/";
  const isActive = (p: string) => pathname === p || pathname.startsWith(p + "/");

  useEffect(() => {
    const h = () => setScrolled(window.scrollY > 12);
    h();
    window.addEventListener("scroll", h, { passive: true });
    return () => window.removeEventListener("scroll", h);
  }, []);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  const link = "px-3 h-9 inline-flex items-center rounded-full text-sm font-medium transition-colors";

  return (
    <>
      <div className="fixed top-3 sm:top-4 inset-x-0 z-50 px-3 sm:px-4 flex justify-center pointer-events-none">
        <header className={`pointer-events-auto w-full max-w-6xl rounded-full border transition-colors duration-300 ${scrolled || open ? "bg-background/85 backdrop-blur-xl border-borderLine" : "bg-transparent border-transparent"}`}>
          <div className="h-14 sm:h-16 pl-5 pr-2 sm:pr-3 flex items-center justify-between relative">
            <Link href="/" aria-label="Janus home" className="shrink-0 h-11 inline-flex items-center">
              <JanusLogo className="h-5 sm:h-6 w-auto" />
            </Link>

            <nav className="hidden lg:flex items-center gap-0.5 absolute left-1/2 -translate-x-1/2" aria-label="Main">
              {NAV.map((l) => (
                <Link key={l.name} href={l.path} aria-current={isActive(l.path) ? "page" : undefined}
                  className={`${link} ${isActive(l.path) ? "bg-white/10 text-foreground" : "text-muted hover:text-foreground hover:bg-white/5"}`}>
                  {l.name}
                </Link>
              ))}
              <Menu.Root modal={false}>
                <Menu.Trigger className={`${link} gap-1 outline-none ${MORE.some((m) => !m.external && isActive(m.path)) ? "bg-white/10 text-foreground" : "text-muted hover:text-foreground hover:bg-white/5"} data-[state=open]:bg-white/5 data-[state=open]:text-foreground`}>
                  More <ChevronDown className="w-3.5 h-3.5" />
                </Menu.Trigger>
                <Menu.Portal>
                  <Menu.Content align="end" sideOffset={12} className="z-[60] min-w-44 rounded-2xl bg-panel border border-borderLine p-1.5 shadow-2xl shadow-black/60 data-[state=open]:animate-in">
                    {MORE.map((m) => (
                      <Menu.Item key={m.name} asChild>
                        {m.external ? (
                          <a href={m.path} target="_blank" rel="noreferrer" className="flex items-center justify-between h-10 px-3 rounded-xl text-sm outline-none data-[highlighted]:bg-white/5">
                            {m.name} <ArrowUpRight className="w-3.5 h-3.5 text-muted" />
                          </a>
                        ) : (
                          <Link href={m.path} className="flex items-center h-10 px-3 rounded-xl text-sm outline-none data-[highlighted]:bg-white/5">{m.name}</Link>
                        )}
                      </Menu.Item>
                    ))}
                  </Menu.Content>
                </Menu.Portal>
              </Menu.Root>
            </nav>

            <div className="flex items-center gap-2">
              {CLUSTER === "devnet" && !isLanding && (
                <span className="hidden sm:inline-flex h-8 px-3 items-center rounded-full border border-borderLine text-xs font-medium text-muted">Devnet</span>
              )}
              {isLanding ? (
                <Link href="/app" className="h-10 px-5 rounded-full bg-accent hover:bg-accentHover text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors">
                  Launch App <ArrowUpRight className="w-4 h-4" />
                </Link>
              ) : (
                <ConnectWallet />
              )}
              <button className="lg:hidden w-11 h-11 rounded-full flex items-center justify-center text-muted hover:text-foreground hover:bg-white/5"
                onClick={() => setOpen(!open)} aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open}>
                {open ? <X className="w-5 h-5" /> : <MenuIcon className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </header>
      </div>

      {open && (
        <div className="fixed inset-0 z-40 bg-background pt-24 pb-10 px-5 lg:hidden overflow-y-auto">
          <nav className="flex flex-col items-center text-center" aria-label="Mobile">
            {NAV.map((l) => (
              <Link key={l.name} href={l.path} className={`w-full py-3 text-2xl font-heading font-bold ${isActive(l.path) ? "text-foreground" : "text-foreground/70"}`}>{l.name}</Link>
            ))}
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {MORE.map((m) => m.external ? (
                <a key={m.name} href={m.path} target="_blank" rel="noreferrer" className="h-11 px-4 rounded-full border border-borderLine text-sm text-muted inline-flex items-center gap-1">{m.name} <ArrowUpRight className="w-3.5 h-3.5" /></a>
              ) : (
                <Link key={m.name} href={m.path} className="h-11 px-4 rounded-full border border-borderLine text-sm text-muted inline-flex items-center">{m.name}</Link>
              ))}
            </div>
            <div className="mt-8"><ConnectWallet /></div>
          </nav>
        </div>
      )}
    </>
  );
}
