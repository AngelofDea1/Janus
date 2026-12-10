import React from "react";
import { PageHeader, PageShell } from "./kit";

export default function Legal({ title, date, sections }: { title: string; date: string; sections: [string, string][] }) {
  return (
    <PageShell>
      <PageHeader title={title} sub={`Effective ${date}`} />
      <div className="space-y-8">
        {sections.map(([h, p]) => (
          <section key={h}>
            <h2 className="font-heading font-bold text-xl">{h}</h2>
            <p className="mt-2 text-foreground/75 leading-relaxed">{p}</p>
          </section>
        ))}
      </div>
    </PageShell>
  );
}
