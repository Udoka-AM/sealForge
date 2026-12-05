/**
 * Access-gated previews: personal access keys and the signed session cookie.
 *
 * - Keys are random strings handed to each viewer. The server knows only their SHA-256 hashes,
 *   from `SF_PREVIEW_KEYS` ("label:hexhash,label:hexhash"). Removing a label revokes that
 *   viewer at once, because every request checks the label is still listed.
 * - The session is `label.expiry.hmac` in a `__Host-` cookie, signed with `SF_PREVIEW_SECRET`
 *   (HMAC-SHA256). Rotating the secret ends every session.
 *
 * Pure functions take their inputs as arguments so they can be tested without a request.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "__Host-sf_preview";
export const SESSION_TTL_S = 7 * 24 * 60 * 60;

const LABEL = /^[a-z0-9][a-z0-9-]{0,31}$/;
const HEX64 = /^[0-9a-f]{64}$/;

export type KeyEntry = { label: string; hash: Buffer };

/** Parses `SF_PREVIEW_KEYS`. Malformed entries are skipped, never half-trusted. */
export function parseKeys(raw: string | undefined): KeyEntry[] {
  if (!raw) return [];
  const out: KeyEntry[] = [];
  for (const part of raw.split(",")) {
    const [label, hash] = part.trim().split(":");
    if (label && hash && LABEL.test(label) && HEX64.test(hash)) {
      out.push({ label, hash: Buffer.from(hash, "hex") });
    }
  }
  return out;
}

export function hashKey(key: string): Buffer {
  return createHash("sha256").update(key, "utf8").digest();
}

/** The label whose hash matches `key`, comparing every entry in constant time. */
export function matchKey(key: string, keys: KeyEntry[]): string | null {
  if (typeof key !== "string" || key.length < 16 || key.length > 128) return null;
  const h = hashKey(key);
  let found: string | null = null;
  for (const k of keys) {
    if (timingSafeEqual(h, k.hash) && found === null) found = k.label;
  }
  return found;
}

function secretOk(secret: string | undefined): secret is string {
  return typeof secret === "string" && secret.length >= 32;
}

function mac(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body).digest("base64url");
}

export function signSession(label: string, nowS: number, secret: string): string {
  const body = `${label}.${nowS + SESSION_TTL_S}`;
  return `${body}.${mac(secret, body)}`;
}

/** The viewer's label if the cookie is genuine, unexpired and the label is still listed. */
export function verifySession(
  cookie: string | undefined,
  nowS: number,
  secret: string | undefined,
  keys: KeyEntry[],
): string | null {
  if (!cookie || !secretOk(secret)) return null;
  const parts = cookie.split(".");
  if (parts.length !== 3) return null;
  const [label, exp, sig] = parts as [string, string, string];
  if (!LABEL.test(label) || !/^\d{1,12}$/.test(exp)) return null;
  const want = Buffer.from(mac(secret, `${label}.${exp}`));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  if (Number(exp) <= nowS) return null;
  return keys.some((k) => k.label === label) ? label : null;
}

/** Whether previews are configured at all on this deployment. */
export function previewsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return secretOk(env.SF_PREVIEW_SECRET) && parseKeys(env.SF_PREVIEW_KEYS).length > 0;
}
