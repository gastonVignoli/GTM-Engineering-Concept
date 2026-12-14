import { describe, expect, it, vi } from "vitest";
import { fetchWithRetry, HttpError, retryAfterMs } from "../src/lib/http.js";
import { sign, verifySignature, verifyToken } from "../src/lib/webhook.js";
import { IdempotencyCache } from "../src/lib/idempotency.js";
import { TokenBucket } from "../src/lib/rateLimiter.js";

const noSleep = async () => {};

describe("fetchWithRetry", () => {
  it("retries 429 then succeeds", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response("slow down", { status: 429, headers: { "retry-after": "0" } }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));
    const res = await fetchWithRetry("https://x.test", {}, { fetchImpl, sleep: noSleep });
    expect(await res.text()).toBe("ok");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("fails fast on 400", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("bad", { status: 400 }));
    await expect(fetchWithRetry("https://x.test", {}, { fetchImpl, sleep: noSleep })).rejects.toBeInstanceOf(HttpError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("gives up after the retry budget", async () => {
    const fetchImpl = vi.fn().mockImplementation(async () => new Response("down", { status: 503 }));
    await expect(fetchWithRetry("https://x.test", {}, { fetchImpl, sleep: noSleep, retries: 2 })).rejects.toThrow(/503/);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("parses Retry-After seconds", () => expect(retryAfterMs("2")).toBe(2000));
});

describe("webhook signatures", () => {
  const secret = "s3cret";
  const body = '{"a":1}';
  const ts = "1700000000";
  it("accepts a valid signature", () =>
    expect(verifySignature({ secret, rawBody: body, timestamp: ts, signature: sign(secret, ts, body), nowSec: 1700000010 })).toBe(true));
  it("rejects a tampered body", () =>
    expect(verifySignature({ secret, rawBody: '{"a":2}', timestamp: ts, signature: sign(secret, ts, body), nowSec: 1700000010 })).toBe(false));
  it("rejects replays outside the window", () =>
    expect(verifySignature({ secret, rawBody: body, timestamp: ts, signature: sign(secret, ts, body), nowSec: 1700009999 })).toBe(false));
});

describe("idempotency + rate limit", () => {
  it("dedupes event ids", () => {
    const c = new IdempotencyCache();
    expect(c.firstTime("e1")).toBe(true);
    expect(c.firstTime("e1")).toBe(false);
  });
  it("token bucket makes callers wait when empty", () => {
    let t = 0;
    const b = new TokenBucket(1, 1, () => t);
    expect(b.take()).toBe(0);
    expect(b.take()).toBe(1000);
    t = 2000;
    expect(b.take()).toBe(0);
  });
});

describe("verifyToken", () => {
  const token = "a-long-shared-planhat-token";
  it("accepts the exact token, with or without Bearer", () => {
    expect(verifyToken(token, token)).toBe(true);
    expect(verifyToken(token, `Bearer ${token}`)).toBe(true);
  });
  it("rejects wrong, missing and short tokens", () => {
    expect(verifyToken(token, "nope")).toBe(false);
    expect(verifyToken(token, undefined)).toBe(false);
    expect(verifyToken(undefined, token)).toBe(false);
    expect(verifyToken("short", "short")).toBe(false);
  });
});
