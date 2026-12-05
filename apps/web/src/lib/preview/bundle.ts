/**
 * Preview bundles: private content that lives outside the repository and the image, mounted
 * read-only at `SF_PRIVATE_DIR`. Each preview is a folder `<slug>/` holding `preview.json` and a
 * `media/` folder. Without the directory, or without a valid manifest, a preview doesn't exist.
 */
import { readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import type { PreviewManifest } from "./types";

const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;
const SEGMENT = /^[a-z0-9][a-z0-9._-]{0,99}$/i;

export const MEDIA_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
};

export function isSlug(s: unknown): s is string {
  return typeof s === "string" && SLUG.test(s);
}

function root(dir: string | undefined): string | null {
  if (!dir) return null;
  try {
    return realpathSync(dir);
  } catch {
    return null;
  }
}

/** Reads `<dir>/<slug>/preview.json`, or null if anything is missing or malformed. */
export function loadManifest(
  slug: string,
  dir = process.env.SF_PRIVATE_DIR,
): PreviewManifest | null {
  if (!isSlug(slug)) return null;
  const base = root(dir);
  if (!base) return null;
  try {
    const raw = readFileSync(path.join(base, slug, "preview.json"), "utf8");
    const m = JSON.parse(raw) as PreviewManifest;
    if (m?.slug !== slug || !Array.isArray(m.sections) || !m.nav) return null;
    return m;
  } catch {
    return null;
  }
}

/** Slugs listed in `<dir>/index.json` (`{"previews": ["slug"]}`) that have a valid manifest. */
export function listPreviews(dir = process.env.SF_PRIVATE_DIR): PreviewManifest[] {
  const base = root(dir);
  if (!base) return [];
  try {
    const idx = JSON.parse(readFileSync(path.join(base, "index.json"), "utf8")) as {
      previews?: unknown;
    };
    if (!Array.isArray(idx.previews)) return [];
    return idx.previews
      .filter(isSlug)
      .map((s) => loadManifest(s, dir))
      .filter((m): m is PreviewManifest => m !== null);
  } catch {
    return [];
  }
}

/**
 * The absolute path of a media file, or null. Every segment must be a plain name with an
 * allowed extension, and the real path (symlinks resolved) must stay inside `<slug>/media`.
 */
export function resolveMedia(
  slug: string,
  segments: string[],
  dir = process.env.SF_PRIVATE_DIR,
): { file: string; type: string } | null {
  if (!isSlug(slug) || segments.length === 0 || segments.length > 4) return null;
  if (!segments.every((s) => SEGMENT.test(s) && s !== "." && s !== ".." && !s.includes(".."))) {
    return null;
  }
  const last = segments.at(-1);
  const type = last ? MEDIA_TYPES[path.extname(last).toLowerCase()] : undefined;
  if (!type) return null;
  const base = root(dir);
  if (!base) return null;
  let mediaRoot: string;
  let file: string;
  try {
    mediaRoot = realpathSync(path.join(base, slug, "media"));
    file = realpathSync(path.join(mediaRoot, ...segments));
  } catch {
    return null;
  }
  if (!file.startsWith(mediaRoot + path.sep)) return null;
  try {
    if (!statSync(file).isFile()) return null;
  } catch {
    return null;
  }
  return { file, type };
}
