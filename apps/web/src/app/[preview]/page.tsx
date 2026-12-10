import { notFound } from "next/navigation";
import { PreviewExperience } from "@/components/preview/experience";
import { previewFont } from "@/components/preview/font";
import { gatedManifest } from "@/lib/preview/server";
import type { Lang } from "@/lib/preview/types";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ preview: string }>;
  searchParams: Promise<{ lang?: string }>;
};

/**
 * An access-gated partner preview. The session is checked again here, not only in the layout:
 * prefetch requests skip src/proxy.ts, and a page must never rely on its parent alone.
 */
export default async function PreviewPage({ params, searchParams }: Props) {
  const hit = await gatedManifest((await params).preview);
  if (!hit) notFound();
  const lang: Lang = (await searchParams).lang === "en" ? "en" : "es";
  return (
    <PreviewExperience
      manifest={hit.manifest}
      lang={lang}
      viewer={hit.viewer}
      fontClass={previewFont.variable}
    />
  );
}
