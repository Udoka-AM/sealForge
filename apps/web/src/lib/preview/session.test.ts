import { describe, expect, it } from "vitest";
import {
  hashKey,
  matchKey,
  parseKeys,
  previewsEnabled,
  SESSION_TTL_S,
  signSession,
  verifySession,
} from "./session";

const SECRET = "s".repeat(40);
const KEY_A = "a-key-that-is-long-enough-1";
const KEY_B = "b-key-that-is-long-enough-2";
const RAW = `alice:${hashKey(KEY_A).toString("hex")},bob:${hashKey(KEY_B).toString("hex")}`;
const KEYS = parseKeys(RAW);
const NOW = 1_800_000_000;

describe("access keys", () => {
  it("parses labelled hashes and skips malformed entries", () => {
    const keys = parseKeys(`${RAW},BAD:zz,carol:1234,:${"0".repeat(64)}`);
    expect(keys.map((k) => k.label)).toEqual(["alice", "bob"]);
  });

  it("matches a key to its label only", () => {
    expect(matchKey(KEY_A, KEYS)).toBe("alice");
    expect(matchKey(KEY_B, KEYS)).toBe("bob");
    expect(matchKey("not-a-listed-key-at-all", KEYS)).toBeNull();
  });

  it("rejects keys that are too short or too long before hashing", () => {
    expect(matchKey("short", KEYS)).toBeNull();
    expect(matchKey("x".repeat(129), KEYS)).toBeNull();
  });
});

describe("session cookie", () => {
  it("round-trips for a listed viewer", () => {
    const c = signSession("alice", NOW, SECRET);
    expect(verifySession(c, NOW + 60, SECRET, KEYS)).toBe("alice");
  });

  it("expires after the session lifetime", () => {
    const c = signSession("alice", NOW, SECRET);
    expect(verifySession(c, NOW + SESSION_TTL_S, SECRET, KEYS)).toBeNull();
  });

  it("is revoked the moment the label leaves the key list", () => {
    const c = signSession("alice", NOW, SECRET);
    expect(verifySession(c, NOW, SECRET, parseKeys(RAW.split(",")[1]))).toBeNull();
  });

  it("rejects a cookie signed with another secret (secret rotation ends sessions)", () => {
    const c = signSession("alice", NOW, "t".repeat(40));
    expect(verifySession(c, NOW, SECRET, KEYS)).toBeNull();
  });

  it("rejects tampering with the label or the expiry", () => {
    const [, exp, mac] = signSession("alice", NOW, SECRET).split(".");
    expect(verifySession(`bob.${exp}.${mac}`, NOW, SECRET, KEYS)).toBeNull();
    expect(verifySession(`alice.${Number(exp) + 999999}.${mac}`, NOW, SECRET, KEYS)).toBeNull();
    expect(verifySession(`alice.${exp}.${mac}x`, NOW, SECRET, KEYS)).toBeNull();
  });

  it("rejects malformed cookies", () => {
    for (const c of [undefined, "", "a.b", "a.b.c.d", "ALICE.1.x", "alice.notanumber.x"]) {
      expect(verifySession(c, NOW, SECRET, KEYS)).toBeNull();
    }
  });

  it("refuses to verify anything with a missing or weak secret", () => {
    const c = signSession("alice", NOW, "short");
    expect(verifySession(c, NOW, "short", KEYS)).toBeNull();
    expect(verifySession(c, NOW, undefined, KEYS)).toBeNull();
  });
});

describe("previewsEnabled", () => {
  it("needs both a strong secret and at least one key", () => {
    expect(
      previewsEnabled({
        SF_PREVIEW_SECRET: SECRET,
        SF_PREVIEW_KEYS: RAW,
      } as unknown as NodeJS.ProcessEnv),
    ).toBe(true);
    expect(previewsEnabled({ SF_PREVIEW_SECRET: SECRET } as unknown as NodeJS.ProcessEnv)).toBe(
      false,
    );
    expect(
      previewsEnabled({
        SF_PREVIEW_SECRET: "short",
        SF_PREVIEW_KEYS: RAW,
      } as unknown as NodeJS.ProcessEnv),
    ).toBe(false);
  });
});
