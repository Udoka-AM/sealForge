"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

/**
 * Exchanges an access key for a session. A shared link carries the key in the URL fragment
 * (`/access#k=…`), which browsers never send to the server, so it stays out of every log.
 */
export function AccessForm() {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "wrong" | "slow">("idle");

  const submit = useCallback(
    async (value: string) => {
      setState("busy");
      try {
        const res = await fetch("/api/preview/session", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ key: value }),
          credentials: "same-origin",
        });
        if (res.ok) {
          const { path } = (await res.json()) as { path: string };
          router.replace(path.startsWith("/") && !path.startsWith("//") ? path : "/");
          router.refresh();
          return;
        }
        setState(res.status === 429 ? "slow" : "wrong");
      } catch {
        setState("wrong");
      }
    },
    [router],
  );

  useEffect(() => {
    const m = /(?:^#|&)k=([A-Za-z0-9_-]{16,128})/.exec(window.location.hash);
    if (!m?.[1]) return;
    window.history.replaceState(null, "", window.location.pathname);
    void submit(m[1]);
  }, [submit]);

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (key.trim()) void submit(key.trim());
      }}
    >
      <label className="block text-sm text-muted" htmlFor="access-key">
        Access key
      </label>
      <input
        id="access-key"
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={key}
        onChange={(e) => setKey(e.target.value)}
        className="w-full rounded-[var(--radius-control)] border border-border bg-surface px-3 py-2.5 font-mono text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
      />
      <button
        type="submit"
        disabled={state === "busy"}
        className="rounded-[var(--radius-control)] bg-primary px-4 py-2.5 text-sm font-semibold text-primary-ink disabled:opacity-60"
      >
        {state === "busy" ? "Checking…" : "Open"}
      </button>
      <p role="status" className="min-h-5 text-sm text-muted">
        {state === "wrong" ? "That key didn't work." : null}
        {state === "slow" ? "Too many tries. Wait 15 minutes and try again." : null}
      </p>
    </form>
  );
}
