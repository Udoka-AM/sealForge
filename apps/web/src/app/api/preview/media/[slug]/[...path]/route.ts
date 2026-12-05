import { readFile } from "node:fs/promises";
import { resolveMedia } from "@/lib/preview/bundle";
import { currentViewer } from "@/lib/preview/server";

export const dynamic = "force-dynamic";

const notFound = () =>
  new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });

/** Serves a preview's media to signed-in viewers only. Everyone else gets the same 404. */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ slug: string; path: string[] }> },
) {
  if (!(await currentViewer())) return notFound();
  const { slug, path } = await ctx.params;
  const hit = resolveMedia(slug, path);
  if (!hit) return notFound();
  const body = await readFile(hit.file);
  return new Response(new Uint8Array(body), {
    headers: {
      "content-type": hit.type,
      "cache-control": "private, max-age=3600",
      "x-robots-tag": "noindex, nofollow, noarchive",
      "cross-origin-resource-policy": "same-origin",
    },
  });
}
