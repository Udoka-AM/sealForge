import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const REF = "123e4567-e89b-42d3-a456-426614174000";
let ip = 0;

function order(body: Record<string, unknown>) {
  ip += 1;
  return POST(
    new NextRequest("http://localhost/api/gallery/orders", {
      method: "POST",
      headers: { "x-forwarded-for": `10.0.0.${ip}` },
      body: JSON.stringify(body),
    }),
  );
}

const valid = {
  reference: REF,
  workId: "9",
  email: "buyer@example.com",
  name: "A Buyer",
  delivery: "1 Example Street, Lagos",
};

describe("gallery orders", () => {
  beforeEach(() => {
    vi.stubEnv("EMAIL_API", "re_test");
    vi.stubEnv("GALLERY_ORDER_EMAIL_TO", "seller@example.com");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("emails the seller with the work, amount and memo, and replies to the buyer", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await order(valid);
    expect(response.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    const sent = JSON.parse(init.body as string);
    expect(sent.to).toEqual(["seller@example.com"]);
    expect(sent.reply_to).toBe("buyer@example.com");
    expect(sent.text).toContain("1.00000000 ZEC");
    expect(sent.text).toContain(`SF Gallery ${REF}`);
    expect(sent.text).toContain("has not been verified");
  });

  it("rejects an unknown work, a bad reference, a bad email and missing delivery details", async () => {
    vi.stubGlobal("fetch", vi.fn());
    expect((await order({ ...valid, workId: "nope" })).status).toBe(400);
    expect((await order({ ...valid, reference: "short" })).status).toBe(400);
    expect((await order({ ...valid, email: "not-an-email" })).status).toBe(400);
    expect((await order({ ...valid, delivery: "" })).status).toBe(400);
  });

  it("sends nothing for a filled honeypot", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect((await order({ ...valid, website: "spam" })).status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports an email failure instead of pretending the order went through", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 500 })),
    );
    expect((await order(valid)).status).toBe(502);
  });

  it("refuses orders when email isn't configured", async () => {
    vi.stubEnv("EMAIL_API", "");
    expect((await order(valid)).status).toBe(503);
  });

  it("limits repeated orders from one connection", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200 })),
    );
    const req = () =>
      POST(
        new NextRequest("http://localhost/api/gallery/orders", {
          method: "POST",
          headers: { "x-forwarded-for": "192.0.2.1" },
          body: JSON.stringify(valid),
        }),
      );
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await req()).status);
    expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
    expect(statuses[5]).toBe(429);
  });
});
