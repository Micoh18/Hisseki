import { afterEach, describe, expect, it } from "vitest";
import { RateLimiter, clientIp, envLimit } from "../src/lib/wallet/rate-limit";

describe("RateLimiter", () => {
  it("allows the limit, then says how long to wait, then opens a new window", () => {
    const limiter = new RateLimiter(3, 60_000);
    expect([limiter.take("a", 0), limiter.take("a", 1), limiter.take("a", 2)]).toEqual([0, 0, 0]);
    expect(limiter.take("a", 30_000)).toBe(30);
    expect(limiter.take("a", 59_999)).toBe(1);
    expect(limiter.take("a", 60_000)).toBe(0);
  });

  it("counts each key on its own", () => {
    const limiter = new RateLimiter(1, 60_000);
    expect(limiter.take("a", 0)).toBe(0);
    expect(limiter.take("a", 1)).toBeGreaterThan(0);
    expect(limiter.take("b", 1)).toBe(0);
  });
});

describe("clientIp", () => {
  it("takes the first forwarded address", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    expect(clientIp(new Headers({ "x-real-ip": "203.0.113.8" }))).toBe("203.0.113.8");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});

describe("envLimit", () => {
  afterEach(() => {
    delete process.env.PROBE_LIMIT;
  });

  it("reads a positive integer and falls back otherwise", () => {
    expect(envLimit("PROBE_LIMIT", 120)).toBe(120);
    process.env.PROBE_LIMIT = "40";
    expect(envLimit("PROBE_LIMIT", 120)).toBe(40);
    for (const bad of ["0", "-3", "1.5", "many"]) {
      process.env.PROBE_LIMIT = bad;
      expect(envLimit("PROBE_LIMIT", 120)).toBe(120);
    }
  });
});
