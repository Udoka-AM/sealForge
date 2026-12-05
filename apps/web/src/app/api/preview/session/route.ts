import { NextResponse } from "next/server";
import { AttemptLimiter, clientAddress } from "@/lib/preview/attempts";
import { listPreviews } from "@/lib/preview/bundle";
import {
  matchKey,
  parseKeys,
  previewsEnabled,
  SESSION_COOKIE,
  SESSION_TTL_S,
  signSession,
} from "@/lib/preview/session";

export const dynamic = "force-dynamic";

const limiter = new AttemptLimiter();
const NOPE = () =>
  NextResponse.json(
    { error: "invalid" },
    { status: 401, headers: { "cache-control": "no-store" } },
  );

/** Exchanges a personal access key for a session cookie. */
export async function POST(request: Request) {
  // Same-origin JSON only: a cross-site form can't send JSON without a preflight we never allow.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return NOPE();
  if (!request.headers.get("content-type")?.startsWith("application/json")) return NOPE();
  if (!limiter.take(clientAddress(request.headers))) {
    return NextResponse.json(
      { error: "slow_down" },
      { status: 429, headers: { "retry-after": "900", "cache-control": "no-store" } },
    );
  }
  const secret = process.env.SF_PREVIEW_SECRET;
  if (!previewsEnabled() || !secret) return NOPE();

  let key: unknown;
  try {
    key = ((await request.json()) as { key?: unknown }).key;
  } catch {
    return NOPE();
  }
  const label =
    typeof key === "string" ? matchKey(key.trim(), parseKeys(process.env.SF_PREVIEW_KEYS)) : null;
  if (!label) return NOPE();

  const first = listPreviews()[0];
  const res = NextResponse.json(
    { path: first ? `/${first.slug}` : "/" },
    { headers: { "cache-control": "no-store" } },
  );
  res.cookies.set(SESSION_COOKIE, signSession(label, Math.floor(Date.now() / 1000), secret), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_S,
  });
  return res;
}

/** Signs the viewer out. */
export async function DELETE(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return NOPE();
  const res = new NextResponse(null, { status: 204, headers: { "cache-control": "no-store" } });
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
