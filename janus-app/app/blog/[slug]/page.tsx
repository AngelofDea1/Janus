import React from "react";
import Blocks from "@/components/Blocks";
import Link from "next/link";
import Image from "next/image";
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
      <h1 className="mt-2 font-heading font-extrabold text-[28px] sm:text-3xl tracking-tight leading-tight">{post.title.replace(/-/g, "\u2011")}</h1>
      {post.cover && !post.blocks.some((b) => "img" in b && b.img === post.cover) && (
        <div className="mt-8 overflow-hidden rounded-3xl border border-borderLine">
          <Image src={post.cover} alt="" width={1600} height={700} priority sizes="(min-width: 768px) 720px, 100vw" className="w-full h-auto" />
        </div>
      )}
      <Blocks blocks={post.blocks} />
      <div className="mt-14"><Link href="/app" className={btnPrimary}>Launch App</Link></div>
    </PageShell>
  );
}
