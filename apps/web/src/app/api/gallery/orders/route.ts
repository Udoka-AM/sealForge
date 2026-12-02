import { type NextRequest, NextResponse } from "next/server";
import { findWork, zecString } from "@/lib/gallery-pricing";

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const NO_STORE = { "Cache-Control": "no-store" };

/** At most 5 orders per client per 10 minutes. Memory only; nothing is logged. */
const WINDOW_MS = 10 * 60_000;
const MAX_PER_WINDOW = 5;
const hits = new Map<string, number[]>();

function limited(client: string, now: number): boolean {
  const recent = (hits.get(client) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(client, recent);
  if (hits.size > 5000) {
    for (const [key, times] of hits) {
      if (times.every((t) => now - t >= WINDOW_MS)) hits.delete(key);
    }
  }
  return recent.length > MAX_PER_WINDOW;
}

const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

/**
 * A buyer says they've paid. We can't see a shielded payment from here, so
 * this only tells the seller, who checks their own wallet for the order's memo
 * and amount before shipping. Nothing is stored: the order exists in the email.
 */
export async function POST(req: NextRequest) {
  const key = process.env.EMAIL_API;
  const to = process.env.GALLERY_ORDER_EMAIL_TO;
  if (!key || !to) {
    return NextResponse.json(
      { error: "Orders are not open yet. Please message the seller." },
      { status: 503, headers: NO_STORE },
    );
  }

  const client = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (limited(client, Date.now())) {
    return NextResponse.json(
      { error: "Too many orders from this connection. Please wait a few minutes." },
      { status: 429, headers: NO_STORE },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400, headers: NO_STORE });
  }

  // Hidden field a person never fills in; bots do. Pretend success.
  if (text(body.website, 100)) return NextResponse.json({ ok: true }, { headers: NO_STORE });

  const reference = text(body.reference, 40);
  const work = findWork(text(body.workId, 20));
  const email = text(body.email, 320);
  const name = text(body.name, 120);
  const delivery = text(body.delivery, 1500);

  if (!UUID.test(reference) || !work) {
    return NextResponse.json({ error: "Invalid order." }, { status: 400, headers: NO_STORE });
  }
  if (!EMAIL.test(email)) {
    return NextResponse.json(
      { error: "Please enter a valid email address." },
      { status: 400, headers: NO_STORE },
    );
  }
  if (delivery.length < 5) {
    return NextResponse.json(
      { error: "Please add your delivery details." },
      { status: 400, headers: NO_STORE },
    );
  }

  const amount = zecString(work.priceZec);
  const memo = `SF Gallery ${reference}`;
  const message = [
    `New gallery order: work ${work.title}`,
    "",
    `Amount to check for: ${amount} ZEC`,
    `Payment memo: ${memo}`,
    "",
    "Check your wallet for a payment with that memo and amount before shipping.",
    "The buyer says they have paid; this has not been verified.",
    "",
    `Buyer: ${name || "(no name given)"}`,
    `Email: ${email}`,
    "",
    "Delivery details:",
    delivery,
  ].join("\n");

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        from: process.env.GALLERY_ORDER_EMAIL_FROM || "SealForge Gallery <onboarding@resend.dev>",
        to: [to],
        reply_to: email,
        subject: `Gallery order: ${work.title} (${reference.slice(0, 8)})`,
        text: message,
      }),
    });
    if (!response.ok) throw new Error("email provider refused");
  } catch {
    return NextResponse.json(
      { error: "We couldn't send your order. Please message the seller directly." },
      { status: 502, headers: NO_STORE },
    );
  }
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
