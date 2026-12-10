import Link from "next/link";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { PageHeader, PageShell } from "@/components/ui/kit";
import { POSTS } from "@/lib/posts";

export const metadata = { title: "Blog | Janus" };

export default function BlogPage() {
  return (
    <PageShell>
      <PageHeader title="Blog" sub="Updates and guides from the Janus team." />
      <div className="space-y-3">
        {POSTS.map((p) => (
          <Link key={p.slug} href={`/blog/${p.slug}`} className="group block overflow-hidden rounded-3xl border border-borderLine bg-panel hover:bg-white/[0.03] transition-colors">
            {p.cover && (
              <div className="relative aspect-[16/7] overflow-hidden border-b border-borderLine">
                <Image src={p.cover} alt="" fill sizes="(min-width: 768px) 720px, 100vw" className="object-cover object-top transition-transform duration-500 group-hover:scale-[1.02] motion-reduce:transition-none" />
              </div>
            )}
            <div className="flex items-center justify-between gap-4 p-5 sm:p-6">
              <div className="min-w-0">
                <div className="text-xs text-muted">{p.date}</div>
                <h2 className="mt-1 font-heading font-bold text-lg">{p.title}</h2>
                <p className="mt-1 text-sm text-muted">{p.excerpt}</p>
              </div>
              <ArrowRight className="shrink-0 w-4 h-4 text-muted transition-transform group-hover:translate-x-0.5" />
            </div>
          </Link>
        ))}
      </div>
    </PageShell>
  );
}
