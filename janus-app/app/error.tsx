"use client";
import { btnPrimary } from "@/components/ui/kit";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center px-6 pt-32 pb-24">
      <h1 className="font-heading font-extrabold text-4xl">Something went wrong</h1>
      <p className="mt-3 text-muted">Try again. If it keeps happening, refresh the page.</p>
      <button onClick={reset} className={`${btnPrimary} mt-8`}>Try again</button>
    </div>
  );
}
