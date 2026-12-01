import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { galleryCollection } from "@/content/gallery-collection";
import { priceZatForWork, zatoshiFor } from "@/lib/gallery-pricing";
import { GET } from "./[reference]/route";

const REF = "123e4567-e89b-42d3-a456-426614174000";
const work = galleryCollection[0];

function call(query: string) {
  const req = new NextRequest(`http://localhost/api/gallery/payments/${REF}?${query}`);
  return GET(req, { params: Promise.resolve({ reference: REF }) });
}

describe("gallery payment verification", () => {
  beforeEach(() => {
    vi.stubEnv("GALLERY_PAYMENT_VERIFIER_URL", "http://verifier.test/check");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("prices a work from the collection, not from the request", () => {
    expect(work).toBeDefined();
    expect(priceZatForWork(work?.id ?? "")).toBe(zatoshiFor(work?.usd ?? 0));
    expect(priceZatForWork("not-a-work")).toBeUndefined();
  });

  it("ignores an amount supplied by the buyer", async () => {
    const fetchMock = vi.fn(async () => Response.json({ status: "awaiting" }));
    vi.stubGlobal("fetch", fetchMock);
    await call(`work=${work?.id}&amountZat=1`);
    const body = JSON.parse(
      (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string,
    );
    expect(body.amountZat).toBe(String(zatoshiFor(work?.usd ?? 0)));
  });

  it("rejects an unknown work and a malformed reference", async () => {
    expect((await call("work=nope")).status).toBe(400);
    const bad = await GET(new NextRequest("http://localhost/x?work=" + work?.id), {
      params: Promise.resolve({ reference: "short" }),
    });
    expect(bad.status).toBe(400);
  });

  it("reports verified only with at least one confirmation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ status: "verified", confirmations: 0 })),
    );
    expect((await (await call(`work=${work?.id}`)).json()).status).toBe("awaiting");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ status: "verified", confirmations: 1 })),
    );
    expect((await (await call(`work=${work?.id}`)).json()).status).toBe("verified");
  });

  it("never reports verified when no verifier is configured", async () => {
    vi.stubEnv("GALLERY_PAYMENT_VERIFIER_URL", "");
    const result = await (await call(`work=${work?.id}`)).json();
    expect(result.status).toBe("awaiting");
    expect(result.configured).toBe(false);
  });
});
