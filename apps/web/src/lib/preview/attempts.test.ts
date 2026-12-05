import { describe, expect, it } from "vitest";
import { AttemptLimiter, clientAddress } from "./attempts";

describe("attempt limiter", () => {
  it("allows the budget, then refuses until the window passes", () => {
    const l = new AttemptLimiter(3, 1000);
    expect([l.take("a", 0), l.take("a", 1), l.take("a", 2)]).toEqual([true, true, true]);
    expect(l.take("a", 3)).toBe(false);
    expect(l.take("b", 3)).toBe(true);
    expect(l.take("a", 1001)).toBe(true);
  });

  it("reads the forwarded client address", () => {
    expect(clientAddress(new Headers({ "x-real-ip": "1.2.3.4" }))).toBe("1.2.3.4");
    expect(clientAddress(new Headers({ "x-forwarded-for": "5.6.7.8, 10.0.0.1" }))).toBe("5.6.7.8");
    expect(clientAddress(new Headers())).toBe("unknown");
  });
});
