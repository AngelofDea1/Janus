import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { DOCS } from "@/lib/docs";
import { PageHeader, PageShell } from "@/components/ui/kit";

export const metadata = { title: "Docs | Janus" };

export default function DocsPage() {
  return (
    <PageShell>
      <PageHeader title="Docs" sub="Everything about how Janus works on Solana." />
      <div className="space-y-3">
        {DOCS.map((d) => (
          <Link key={d.slug} href={`/docs/${d.slug}`}
            className="group flex items-center justify-between gap-4 rounded-3xl border border-borderLine bg-panel hover:bg-white/[0.03] transition-colors p-5 sm:p-6">
            <div className="min-w-0">
              <h2 className="font-heading font-bold text-lg">{d.title}</h2>
              <p className="mt-1 text-sm text-muted">{d.blurb}</p>
            </div>
            <span className="shrink-0 flex items-center gap-3 text-xs text-muted">
              <span className="hidden sm:inline">{d.read}</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
        ))}
      </div>
    </PageShell>
  );
}
