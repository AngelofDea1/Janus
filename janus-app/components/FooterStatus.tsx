"use client";

import React from "react";
import { useJson } from "@/lib/hooks";

type Health = { cluster: string; coingecko: boolean; keeperKey: boolean };

/** A live status line from /api/health, so the footer says what is actually running. */
export default function FooterStatus() {
  const { data, error } = useJson<Health>("/api/health", 120_000);
  const ok = data && data.coingecko && data.keeperKey;
  const text = error ? "Status unavailable" : !data ? "Checking status" : ok ? `All systems normal on Solana ${data.cluster}` : `Partial service on Solana ${data.cluster}`;
  return (
    <p className="mt-5 inline-flex items-center gap-2 h-8 px-3 rounded-full border border-borderLine text-xs text-muted" aria-live="polite">
      <span className={`w-2 h-2 rounded-full ${ok ? "bg-emerald-400 live-dot" : data ? "bg-amber-400" : "bg-white/30"}`} aria-hidden />
      {text}
    </p>
  );
}
