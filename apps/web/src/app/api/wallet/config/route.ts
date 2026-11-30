import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * What the in-browser wallet needs to know at runtime: which network this
 * deployment serves and the gRPC-web lightwallet endpoint it syncs from.
 * Nothing about any wallet is sent here; this only reads the server's config.
 */
export function GET() {
  // No guess: a deployment that doesn't say which network it serves gets no
  // wallet, rather than a wallet on the wrong chain.
  const configured = process.env.NEXT_PUBLIC_DEFAULT_NETWORK ?? process.env.SF_NETWORK ?? "";
  const network = ["mainnet", "testnet", "regtest"].includes(configured) ? configured : null;
  const grpcWeb =
    process.env.LIGHTWALLETD_GRPCWEB ?? process.env.NEXT_PUBLIC_LIGHTWALLETD_GRPCWEB ?? null;
  return NextResponse.json({ network, grpcWeb }, { headers: { "cache-control": "no-store" } });
}
