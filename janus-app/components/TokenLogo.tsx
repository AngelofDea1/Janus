/* eslint-disable @next/next/no-img-element */
"use client";
import React, { useState } from "react";

/** Token or venue logo from CoinGecko, with a lettered fallback. */
export default function TokenLogo({ src, label, size = 28, className = "" }: { src?: string | null; label: string; size?: number; className?: string }) {
  const [broken, setBroken] = useState(false);
  const s = { width: size, height: size };
  if (!src || broken) {
    return (
      <span style={s} className={`inline-flex shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-semibold text-foreground/80 ${className}`} aria-hidden>
        {label.slice(0, 3).toUpperCase()}
      </span>
    );
  }
  return <img src={src} alt="" width={size} height={size} loading="lazy" onError={() => setBroken(true)} style={s} className={`shrink-0 rounded-full bg-white/5 object-cover ${className}`} />;
}
