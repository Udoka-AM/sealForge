import { createHash, randomBytes } from "node:crypto";

/**
 * Key attempts per client: at most `limit` in any `windowMs`. Clients are told apart by a
 * salted hash of their address; the salt is drawn at startup and the address is never stored
 * or logged.
 */
export class AttemptLimiter {
  private readonly salt = randomBytes(16);
  private readonly seen = new Map<string, number[]>();

  constructor(
    private readonly limit = 5,
    private readonly windowMs = 15 * 60 * 1000,
  ) {}

  private id(client: string): string {
    return createHash("sha256").update(this.salt).update(client).digest("base64url");
  }

  /** Records an attempt. Returns false when the client is over its budget. */
  take(client: string, now = Date.now()): boolean {
    const id = this.id(client);
    const recent = (this.seen.get(id) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.limit) {
      this.seen.set(id, recent);
      return false;
    }
    recent.push(now);
    this.seen.set(id, recent);
    if (this.seen.size > 10_000) this.sweep(now);
    return true;
  }

  private sweep(now: number) {
    for (const [k, v] of this.seen) {
      if (v.every((t) => now - t >= this.windowMs)) this.seen.delete(k);
    }
  }
}

/** The client's address as the edge forwards it; one shared bucket if absent. */
export function clientAddress(headers: Headers): string {
  return (
    headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown"
  );
}
