"use client";
import React, { useEffect, useState } from "react";
import NumberFlow from "@number-flow/react";

export function Stat({ label, value, format, suffix }: { label: string; value: number; format: Parameters<typeof NumberFlow>[0]["format"]; suffix?: string }) {
  const [v, setV] = useState(0);
  useEffect(() => { const id = setTimeout(() => setV(value), 350); return () => clearTimeout(id); }, [value]);
  return (
    <div className="py-6 px-3 sm:px-4 min-w-0">
      <div className="font-heading font-bold text-xl sm:text-3xl text-foreground truncate">
        <NumberFlow value={v} format={format} suffix={suffix} />
      </div>
      <div className="mt-1.5 text-xs text-muted">{label}</div>
    </div>
  );
}
