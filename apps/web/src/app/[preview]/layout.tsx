import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { gatedManifest } from "@/lib/preview/server";
import { tr } from "@/lib/preview/types";
import "@/components/preview/preview.css";

type Props = { children: ReactNode; params: Promise<{ preview: string }> };

// Without a session, a preview is indistinguishable from any missing page.
export async function generateMetadata({ params }: Omit<Props, "children">): Promise<Metadata> {
  const hit = await gatedManifest((await params).preview);
  return {
    title: hit ? tr(hit.manifest.title, "es") : "Not found",
    robots: {
      index: false,
      follow: false,
      nocache: true,
      googleBot: { index: false, follow: false },
    },
    openGraph: null,
  };
}

export default async function PreviewLayout({ children, params }: Props) {
  if (!(await gatedManifest((await params).preview))) notFound();
  return children;
}
