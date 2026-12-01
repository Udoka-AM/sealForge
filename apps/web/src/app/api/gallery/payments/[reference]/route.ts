import { type NextRequest, NextResponse } from "next/server";

const WALLET =
  "u1zkk5sdqd2jxpfcwqdrvczz6cwsmx482jcch9nkarrssg4jjz9qpr9y5m5w4gn4ejhukneju97knu9hh43yddk7afd9rrv2gxkml7nfnu2mmqtr6dmfmqaqrs0xc7qlh0a04k69wug07tm7j9u7ngapgfglxjphvn256klrq6mq9nxzv0";

type VerificationResponse = {
  status: "awaiting" | "verified";
  confirmations?: number;
};

/**
 * A payment verifier must scan the gallery wallet with its incoming viewing
 * key and match all three values: recipient, memo reference, and zatoshi
 * amount. A shielded payment cannot be verified from a public address alone.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  const amountZat = req.nextUrl.searchParams.get("amountZat");

  if (!/^[a-f0-9-]{36}$/i.test(reference) || !/^\d{1,16}$/.test(amountZat ?? "")) {
    return NextResponse.json({ error: "Invalid payment reference." }, { status: 400 });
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
      body: JSON.stringify({ reference, amountZat, recipient: WALLET }),
    });
    if (!response.ok) throw new Error("Verifier unavailable");

    const result = (await response.json()) as VerificationResponse;
    if (result.status === "verified" && Number.isInteger(result.confirmations) && result.confirmations >= 1) {
      return NextResponse.json(
        { status: "verified", confirmations: result.confirmations },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json({ status: "awaiting", configured: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json(
      { status: "awaiting", configured: true, message: "Unable to check the chain right now. We will keep checking." },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
