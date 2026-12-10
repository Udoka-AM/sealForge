import type { NextConfig } from "next";

import { assetCsp } from "./src/lib/csp";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@sealforge/shieldramp", "@sealforge/bid"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      // Access-gated previews (src/app/[preview]): never indexed or archived, including
      // any page served to a signed-in viewer.
      ...["/access", "/api/preview/:path*"].map((source) => ({
        source,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }],
      })),
      {
        source: "/:path*",
        has: [{ type: "cookie" as const, key: "__Host-sf_preview" }],
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }],
      },
      // Pages get a per-response nonce CSP from src/proxy.ts. Workers and the
      // WebAssembly modules' files get this fixed one.
      ...(process.env.NODE_ENV === "production"
        ? ["/wallet/:path*", "/signer/:path*", "/auditor/:path*", "/scanner/:path*"].map(
            (source) => ({
              source,
              headers: [{ key: "Content-Security-Policy", value: assetCsp() }],
            }),
          )
        : []),
    ];
  },
};

export default nextConfig;
