"use client";
import React, { useId, useRef, useState } from "react";

/** Dependency-free area chart with hover/touch readout. Flat single-colour fill, no gradients. */
export default function AreaChart({ data, format, height = 180 }: {
  data: { t: number; v: number }[]; format: (v: number) => string; height?: number;
}) {
  const id = useId();
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 600, H = height, P = 6;
  if (data.length < 2) return <div style={{ height }} />;
  const vs = data.map((d) => d.v);
  const min = Math.min(...vs), max = Math.max(...vs), span = max - min || 1;
  const x = (i: number) => P + (i / (data.length - 1)) * (W - 2 * P);
  const y = (v: number) => H - P - ((v - min) / span) * (H - 2 * P - 14) - 7;
  const line = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.v).toFixed(1)}`).join("");
  const area = `${line}L${x(data.length - 1)},${H}L${x(0)},${H}Z`;
  const i = hover ?? data.length - 1;

  const onMove = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    setHover(Math.round(f * (data.length - 1)));
  };
  return (
    <div>
      <div className="flex items-baseline justify-between mb-2 text-sm">
        <span className="font-heading font-bold text-lg num">{format(data[i].v)}</span>
        <span className="text-xs text-muted num">{new Date(data[i].t).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
      </div>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full touch-pan-y select-none" style={{ height }} preserveAspectRatio="none"
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Chart">
        <defs><clipPath id={id}><rect width={W} height={H} /></clipPath></defs>
        <g clipPath={`url(#${id})`}>
          <path d={area} fill="rgb(var(--theme-accent))" fillOpacity=".14" />
          <path d={line} fill="none" stroke="rgb(var(--theme-accent-hover))" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          {hover !== null && <line x1={x(i)} x2={x(i)} y1="0" y2={H} stroke="rgb(var(--theme-muted))" strokeOpacity=".5" vectorEffect="non-scaling-stroke" />}
        </g>
      </svg>
    </div>
  );
}
