import Link from "next/link";
import { btnPrimary } from "@/components/ui/kit";

export default function NotFound() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center px-6 pt-32 pb-24">
      <div className="font-heading font-extrabold text-7xl num">404</div>
      <p className="mt-3 text-muted">This page doesn&apos;t exist.</p>
      <Link href="/" className={`${btnPrimary} mt-8`}>Back home</Link>
    </div>
  );
}
