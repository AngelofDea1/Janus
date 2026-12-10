import React from "react";
import Image from "next/image";
import type { Block } from "@/lib/docs";

export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

/** Renders docs and blog content blocks. */
export default function Blocks({ blocks, anchors = false }: { blocks: Block[]; anchors?: boolean }) {
  return (
    <article className="mt-10 space-y-5 leading-relaxed">
      {blocks.map((b, k) => {
        if ("h" in b) return <h2 key={k} id={anchors ? slugify(b.h) : undefined} className="pt-6 font-heading font-bold text-2xl scroll-mt-28">{b.h}</h2>;
        if ("p" in b) return <p key={k} className="text-foreground/80">{b.p}</p>;
        if ("note" in b) return <p key={k} className="rounded-2xl border border-borderLine bg-panel p-4 text-sm text-muted">{b.note}</p>;
        if ("code" in b) return <pre key={k} className="rounded-2xl border border-borderLine bg-panel p-4 text-sm font-mono overflow-x-auto"><code>{b.code}</code></pre>;
        if ("img" in b) return (
          <figure key={k} className="py-2">
            <div className="overflow-hidden rounded-2xl border border-borderLine bg-panel">
              <Image src={b.img} alt={b.alt} width={b.w} height={b.h2} sizes="(min-width: 768px) 720px, 100vw" className="w-full h-auto" />
            </div>
            {b.caption && <figcaption className="mt-2 text-center text-xs text-muted">{b.caption}</figcaption>}
          </figure>
        );
        const Tag = "ol" in b ? "ol" : "ul";
        const items = "ol" in b ? b.ol : b.ul;
        return (
          <Tag key={k} className={`space-y-2 pl-5 text-foreground/80 ${Tag === "ol" ? "list-decimal" : "list-disc"} marker:text-muted`}>
            {items.map((it) => <li key={it} className="pl-1">{it}</li>)}
          </Tag>
        );
      })}
    </article>
  );
}
