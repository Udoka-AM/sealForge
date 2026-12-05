import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isSlug, listPreviews, loadManifest, resolveMedia } from "./bundle";

let dir: string;
let outside: string;

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "pv-"));
  outside = mkdtempSync(path.join(tmpdir(), "pv-out-"));
  writeFileSync(path.join(outside, "secret.jpg"), "x");
  mkdirSync(path.join(dir, "demo", "media", "people"), { recursive: true });
  writeFileSync(
    path.join(dir, "demo", "preview.json"),
    JSON.stringify({ slug: "demo", nav: "Demo", sections: [] }),
  );
  writeFileSync(path.join(dir, "demo", "media", "people", "a.webp"), "x");
  writeFileSync(path.join(dir, "demo", "media", "notes.txt"), "x");
  writeFileSync(path.join(dir, "demo", "preview-copy.jpg"), "x");
  symlinkSync(path.join(outside, "secret.jpg"), path.join(dir, "demo", "media", "link.jpg"));
  mkdirSync(path.join(dir, "wrong"));
  writeFileSync(
    path.join(dir, "wrong", "preview.json"),
    JSON.stringify({ slug: "other", nav: "x", sections: [] }),
  );
  writeFileSync(
    path.join(dir, "index.json"),
    JSON.stringify({ previews: ["demo", "wrong", "../x", "missing"] }),
  );
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
});

describe("preview bundle", () => {
  it("accepts only plain slugs", () => {
    expect(isSlug("demo")).toBe(true);
    for (const s of ["", "../demo", "Demo", "-demo", "a/b", "a".repeat(41)])
      expect(isSlug(s)).toBe(false);
  });

  it("loads a manifest whose slug matches its folder", () => {
    expect(loadManifest("demo", dir)?.slug).toBe("demo");
    expect(loadManifest("wrong", dir)).toBeNull();
    expect(loadManifest("missing", dir)).toBeNull();
    expect(loadManifest("demo", undefined)).toBeNull();
    expect(loadManifest("demo", path.join(dir, "nope"))).toBeNull();
  });

  it("lists only valid previews from the index", () => {
    expect(listPreviews(dir).map((m) => m.slug)).toEqual(["demo"]);
    expect(listPreviews(undefined)).toEqual([]);
  });

  it("serves media inside the preview's media folder", () => {
    expect(resolveMedia("demo", ["people", "a.webp"], dir)?.type).toBe("image/webp");
  });

  it("refuses traversal, odd names, other types and symlinks that leave the folder", () => {
    expect(resolveMedia("demo", ["..", "preview-copy.jpg"], dir)).toBeNull();
    expect(resolveMedia("demo", ["..%2fpreview-copy.jpg"], dir)).toBeNull();
    expect(resolveMedia("demo", ["people", "..", "..", "preview.json"], dir)).toBeNull();
    expect(resolveMedia("demo", ["notes.txt"], dir)).toBeNull();
    expect(resolveMedia("demo", ["link.jpg"], dir)).toBeNull();
    expect(resolveMedia("demo", [], dir)).toBeNull();
    expect(resolveMedia("demo", ["a", "b", "c", "d", "e.jpg"], dir)).toBeNull();
    expect(resolveMedia("../demo", ["people", "a.webp"], dir)).toBeNull();
    expect(resolveMedia("demo", ["people"], dir)).toBeNull();
  });
});
