import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getPost, POSTS } from "@/lib/posts";
import { PageShell } from "@/components/ui/kit";
import { btnPrimary } from "@/lib/ui";

export const dynamicParams = false;
export const generateStaticParams = () => POSTS.map((p) => ({ slug: p.slug }));
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const p = getPost((await params).slug);
  return { title: p ? `${p.title} | Janus` : "Blog" };
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const post = getPost((await params).slug);
  if (!post) notFound();
  return (
    <PageShell>
      <Link href="/blog" className="inline-flex items-center gap-2 h-10 text-sm text-muted hover:text-foreground transition-colors"><ArrowLeft className="w-4 h-4" /> Blog</Link>
      <div className="mt-4 text-xs text-muted">{post.date}</div>
      <h1 className="mt-2 font-heading font-extrabold text-4xl sm:text-5xl tracking-tight text-balance">{post.title}</h1>
      <article className="mt-10 space-y-5 leading-relaxed">
        {post.blocks.map((b, k) => {
          if ("h" in b) return <h2 key={k} className="pt-4 font-heading font-bold text-2xl">{b.h}</h2>;
          if ("p" in b) return <p key={k} className="text-foreground/80">{b.p}</p>;
          if ("note" in b) return <p key={k} className="rounded-2xl border border-borderLine bg-panel p-4 text-sm text-muted">{b.note}</p>;
          if ("code" in b) return <pre key={k} className="rounded-2xl border border-borderLine bg-panel p-4 text-sm font-mono overflow-x-auto"><code>{b.code}</code></pre>;
          const Tag = "ol" in b ? "ol" : "ul";
          const items = "ol" in b ? b.ol : b.ul;
          return <Tag key={k} className={`space-y-2 pl-5 text-foreground/80 ${Tag === "ol" ? "list-decimal" : "list-disc"} marker:text-muted`}>{items.map((it) => <li key={it} className="pl-1">{it}</li>)}</Tag>;
        })}
      </article>
      <div className="mt-14"><Link href="/app" className={btnPrimary}>Launch App</Link></div>
    </PageShell>
  );
}
