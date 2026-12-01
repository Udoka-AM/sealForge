import { type NextRequest, NextResponse } from "next/server";
import { GALLERY_WALLET, priceZatForWork } from "@/lib/gallery-pricing";

type VerificationResponse = {
  status: "awaiting" | "verified";
  confirmations?: number;
};

/**
 * A payment verifier must scan the gallery wallet with its incoming viewing
 * key and match all three values: recipient, memo reference, and zatoshi
 * amount. A shielded payment cannot be verified from a public address alone.
 *
 * The amount is looked up from the work's price on the server. It is never
 * read from the request, or a buyer could ask for a 1 zat payment to be
 * checked against an expensive work.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ reference: string }> },
) {
  const { reference } = await params;
  const workId = req.nextUrl.searchParams.get("work") ?? "";
  const amountZat = priceZatForWork(workId);

  if (!/^[a-f0-9-]{36}$/i.test(reference) || amountZat === undefined) {
    return NextResponse.json({ error: "Invalid payment reference or work." }, { status: 400 });
  }

  const verifier = process.env.GALLERY_PAYMENT_VERIFIER_URL;
  if (!verifier) {
    return NextResponse.json(
      {
        status: "awaiting",
        configured: false,
        message: "Payment verification is being configured. Do not dispatch this work yet.",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const response = await fetch(verifier, {
      method: "POST",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.GALLERY_PAYMENT_VERIFIER_TOKEN
          ? { Authorization: `Bearer ${process.env.GALLERY_PAYMENT_VERIFIER_TOKEN}` }
          : {}),
      },
      body: JSON.stringify({
        reference,
        workId,
        amountZat: String(amountZat),
        recipient: GALLERY_WALLET,
      }),
    });
    if (!response.ok) throw new Error("Verifier unavailable");

    const result = (await response.json()) as VerificationResponse;
    const confirmations = result.confirmations;
    if (
      result.status === "verified" &&
      Number.isInteger(confirmations) &&
      (confirmations ?? 0) >= 1
    ) {
      return NextResponse.json(
        { status: "verified", confirmations },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      { status: "awaiting", configured: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      {
        status: "awaiting",
        configured: true,
        message: "Unable to check the chain right now. We will keep checking.",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
