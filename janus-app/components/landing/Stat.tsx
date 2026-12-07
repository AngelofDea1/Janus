"use client";
import React, { useEffect, useState } from "react";
import NumberFlow from "@number-flow/react";

export function Stat({ label, value, format }: { label: string; value: number; format: Parameters<typeof NumberFlow>[0]["format"] }) {
  const [v, setV] = useState(0);
  useEffect(() => { const id = setTimeout(() => setV(value), 350); return () => clearTimeout(id); }, [value]);
  return (
    <div className="py-6 px-4">
      <div className="font-heading font-bold text-2xl sm:text-3xl text-foreground">
        <NumberFlow value={v} format={format} />
      </div>
      <div className="mt-1.5 text-xs text-muted">{label}</div>
    </div>
  );
}
