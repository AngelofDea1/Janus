import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { DOCS, getDoc, slugify } from "@/lib/docs";
import { PageShell } from "@/components/ui/kit";

export const dynamicParams = false;
export const generateStaticParams = () => DOCS.map((d) => ({ slug: d.slug }));
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const d = getDoc((await params).slug);
  return { title: d ? `${d.title} | Janus Docs` : "Docs" };
}

export default async function DocPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const doc = getDoc(slug);
  if (!doc) notFound();
  const i = DOCS.findIndex((d) => d.slug === slug);
  const prev = DOCS[i - 1], next = DOCS[i + 1];
  const toc = doc.blocks.filter((b): b is { h: string } => "h" in b);

  return (
    <PageShell>
      <Link href="/docs" className="inline-flex items-center gap-2 h-10 text-sm text-muted hover:text-foreground transition-colors"><ArrowLeft className="w-4 h-4" /> Docs</Link>
      <h1 className="mt-4 font-heading font-extrabold text-4xl sm:text-5xl tracking-tight">{doc.title}</h1>
      <p className="mt-3 text-muted">{doc.blurb} · {doc.read}</p>

      <nav aria-label="On this page" className="mt-8 flex flex-wrap gap-2">
        {toc.map((t) => (
          <a key={t.h} href={`#${slugify(t.h)}`} className="h-9 px-4 rounded-full border border-borderLine text-xs font-semibold text-muted hover:text-foreground hover:bg-white/5 inline-flex items-center transition-colors">{t.h}</a>
        ))}
      </nav>

      <article className="mt-10 space-y-5 leading-relaxed">
        {doc.blocks.map((b, k) => {
          if ("h" in b) return <h2 key={k} id={slugify(b.h)} className="pt-6 font-heading font-bold text-2xl scroll-mt-28">{b.h}</h2>;
          if ("p" in b) return <p key={k} className="text-foreground/80">{b.p}</p>;
          if ("note" in b) return <p key={k} className="rounded-2xl border border-borderLine bg-panel p-4 text-sm text-muted">{b.note}</p>;
          if ("code" in b) return <pre key={k} className="rounded-2xl border border-borderLine bg-panel p-4 text-sm font-mono overflow-x-auto"><code>{b.code}</code></pre>;
          const Tag = "ol" in b ? "ol" : "ul";
          const items = "ol" in b ? b.ol : b.ul;
          return (
            <Tag key={k} className={`space-y-2 pl-5 text-foreground/80 ${Tag === "ol" ? "list-decimal" : "list-disc"} marker:text-muted`}>
              {items.map((it) => <li key={it} className="pl-1">{it}</li>)}
            </Tag>
          );
        })}
      </article>

      <div className="mt-16 grid sm:grid-cols-2 gap-3">
        {prev ? <Link href={`/docs/${prev.slug}`} className="rounded-3xl border border-borderLine bg-panel hover:bg-white/[0.03] p-5 transition-colors"><div className="text-xs text-muted inline-flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5" /> Previous</div><div className="mt-1 font-heading font-bold">{prev.title}</div></Link> : <span />}
        {next ? <Link href={`/docs/${next.slug}`} className="rounded-3xl border border-borderLine bg-panel hover:bg-white/[0.03] p-5 sm:text-right transition-colors"><div className="text-xs text-muted inline-flex items-center gap-1 sm:justify-end w-full">Next <ArrowRight className="w-3.5 h-3.5" /></div><div className="mt-1 font-heading font-bold">{next.title}</div></Link> : <span />}
      </div>
    </PageShell>
  );
}
