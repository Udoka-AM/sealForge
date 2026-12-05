import "server-only";
import { cookies } from "next/headers";
import { listPreviews, loadManifest } from "./bundle";
import { parseKeys, SESSION_COOKIE, verifySession } from "./session";
import { type PreviewManifest, tr } from "./types";

/** The signed-in viewer's label, or null. Checked on every request: no cached decision. */
export async function currentViewer(): Promise<string | null> {
  const jar = await cookies();
  return verifySession(
    jar.get(SESSION_COOKIE)?.value,
    Math.floor(Date.now() / 1000),
    process.env.SF_PREVIEW_SECRET,
    parseKeys(process.env.SF_PREVIEW_KEYS),
  );
}

/** The manifest for `slug` if, and only if, the request carries a valid session. */
export async function gatedManifest(
  slug: string,
): Promise<{ viewer: string; manifest: PreviewManifest } | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  const manifest = loadManifest(slug);
  return manifest ? { viewer, manifest } : null;
}

/** Nav entries for a signed-in viewer; none for everyone else. */
export async function previewNavItems(): Promise<{ href: string; label: string }[]> {
  if (!(await currentViewer())) return [];
  return listPreviews().map((m) => ({ href: `/${m.slug}`, label: tr(m.nav, "es") }));
}
