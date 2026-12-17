import React from "react";
import Image from "next/image";
import type { Block } from "@/lib/docs";

export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

const TOKEN = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|\*[^*]+\*)/g;

/** Light inline formatting for content strings: **bold**, *italic*, `code` and [links](url). */
export function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(TOKEN).map((part, i) => {
        if (!part) return null;
        if (part.startsWith("**") && part.endsWith("**")) return <strong key={i} className="font-semibold text-foreground">{part.slice(2, -2)}</strong>;
        if (part.startsWith("`") && part.endsWith("`")) return <code key={i} className="rounded-md border border-borderLine bg-panel px-1.5 py-0.5 font-mono text-[0.9em]">{part.slice(1, -1)}</code>;
        const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
        if (link) {
          const external = /^https?:/.test(link[2]);
          return <a key={i} href={link[2]} {...(external ? { target: "_blank", rel: "noreferrer" } : {})} className="text-foreground underline decoration-white/30 underline-offset-4 hover:decoration-white transition-colors">{link[1]}</a>;
        }
        if (part.length > 2 && part.startsWith("*") && part.endsWith("*")) return <em key={i}>{part.slice(1, -1)}</em>;
        return <React.Fragment key={i}>{part}</React.Fragment>;
      })}
    </>
  );
}

/** Renders docs and blog content blocks. */
export default function Blocks({ blocks, anchors = false }: { blocks: Block[]; anchors?: boolean }) {
  return (
    <article className="mt-10 space-y-5 leading-relaxed">
      {blocks.map((b, k) => {
        if ("h" in b) return <h2 key={k} id={anchors ? slugify(b.h) : undefined} className="pt-6 font-heading font-bold text-2xl scroll-mt-28">{b.h}</h2>;
        if ("p" in b) return <p key={k} className="text-foreground/80"><Inline text={b.p} /></p>;
        if ("note" in b) return <p key={k} className="rounded-2xl border border-borderLine bg-panel p-4 text-sm text-muted"><Inline text={b.note} /></p>;
        if ("code" in b) return <pre key={k} className="rounded-2xl border border-borderLine bg-panel p-4 text-sm font-mono overflow-x-auto"><code>{b.code}</code></pre>;
        if ("table" in b) return (
          <div key={k} className="overflow-x-auto">
            <table className="w-full text-[13px] sm:text-sm border-separate border-spacing-0 rounded-2xl border border-borderLine overflow-hidden">
              <thead>
                <tr>{b.head.map((h, c) => <th key={c} scope="col" className={`bg-panel px-3 sm:px-4 py-3 font-medium text-muted border-b border-borderLine ${b.right?.includes(c) ? "text-right" : "text-left"}`}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {b.table.map((row, r) => (
                  <tr key={r}>{row.map((cell, c) => <td key={c} className={`px-3 sm:px-4 py-3 text-foreground/80 align-top ${r < b.table.length - 1 ? "border-b border-borderLine" : ""} ${b.right?.includes(c) ? "text-right tabular-nums" : ""}`}><Inline text={cell} /></td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        );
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
            {items.map((it) => <li key={it} className="pl-1"><Inline text={it} /></li>)}
          </Tag>
        );
      })}
    </article>
  );
}
