/* eslint-disable @next/next/no-img-element */
"use client";
import React, { useState } from "react";
import { Banknote, Building2, Fuel, Gem, LineChart } from "lucide-react";
import type { AssetKind } from "@/lib/assets";

const ICON: Partial<Record<AssetKind, typeof Gem>> = { fx: Banknote, commodity: Gem, index: LineChart, stock: Building2 };
const ENERGY = /^(WTI|CL|BZ|BRENT|NATGAS|NG|UKOIL|USOIL)$/;

/**
 * Logo from CoinGecko. Assets CoinGecko has no coin for (currencies, commodities, indices, stocks without an xStock)
 * get a class icon instead of a made-up logo; anything else falls back to its letters.
 */
export default function TokenLogo({ src, label, size = 28, kind, className = "" }: { src?: string | null; label: string; size?: number; kind?: AssetKind; className?: string }) {
  const [broken, setBroken] = useState(false);
  const s = { width: size, height: size };
  if (src && !broken) {
    return <img src={src} alt="" width={size} height={size} loading="lazy" onError={() => setBroken(true)} style={s} className={`shrink-0 rounded-full bg-white/5 object-cover ${className}`} />;
  }
  const Icon = kind === "commodity" && ENERGY.test(label.toUpperCase()) ? Fuel : kind ? ICON[kind] : undefined;
  return (
    <span style={s} className={`inline-flex shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-semibold text-foreground/80 ${className}`} aria-hidden>
      {Icon ? <Icon style={{ width: size * 0.5, height: size * 0.5 }} strokeWidth={2} /> : label.slice(0, 3).toUpperCase()}
    </span>
  );
}
