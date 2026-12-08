/**
 * Fixed-window, in-memory, per-key rate limiter. Basic abuse control for the
 * relay: each server instance counts on its own, so the effective limit
 * across N instances is up to N times higher. Put a shared store (or the
 * platform firewall) in front for production traffic.
 */
export class RateLimiter {
  private readonly hits = new Map<string, { windowStart: number; count: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly maxKeys = 10_000,
  ) {}

  /** Records a hit. Returns the seconds to wait when the key is over its limit, otherwise 0. */
  take(key: string, now = Date.now()): number {
    const current = this.hits.get(key);
    if (!current || now - current.windowStart >= this.windowMs) {
      if (!current && this.hits.size >= this.maxKeys) this.evict(now);
      this.hits.set(key, { windowStart: now, count: 1 });
      return 0;
    }
    if (current.count >= this.limit) {
      return Math.max(1, Math.ceil((current.windowStart + this.windowMs - now) / 1000));
    }
    current.count += 1;
    return 0;
  }

  private evict(now: number): void {
    for (const [key, value] of this.hits) {
      if (now - value.windowStart >= this.windowMs) this.hits.delete(key);
    }
    // Still full: drop the oldest entries rather than grow without bound.
    while (this.hits.size >= this.maxKeys) {
      const oldest = this.hits.keys().next().value;
      if (oldest === undefined) break;
      this.hits.delete(oldest);
    }
  }
}

/** Client IP from the proxy headers set by the hosting platform. */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}

/** Positive integer from an env var, or the fallback when unset or invalid. */
export function envLimit(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

/** "45 seconds", "about 1 minute", "about 12 minutes": for "Try again in …". */
export function waitPhrase(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds));
  if (s < 60) return `${s} ${s === 1 ? "second" : "seconds"}`;
  const minutes = Math.ceil(s / 60);
  return `about ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}
