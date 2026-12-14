import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Verify an HMAC-SHA256 signature over `${timestamp}.${rawBody}`.
 * Rejects stale timestamps to block replay attacks.
 */
export function verifySignature(opts: {
  secret: string;
  rawBody: string;
  signature: string | undefined;
  timestamp: string | undefined;
  toleranceSec?: number;
  nowSec?: number;
}): boolean {
  const { secret, rawBody, signature, timestamp, toleranceSec = 300 } = opts;
  if (!signature || !timestamp) return false;
  const ts = Number(timestamp);
  const now = opts.nowSec ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > toleranceSec) return false;

  const expected = sign(secret, timestamp, rawBody);
  const a = Buffer.from(expected);
  const b = Buffer.from(signature.replace(/^sha256=/, ""));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function sign(secret: string, timestamp: string, rawBody: string) {
  return createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
}

/**
 * Static shared-token check, for senders that can set a header but can't compute an HMAC
 * (a Planhat automation webhook step, for example). Constant-time, and refuses short tokens.
 */
export function verifyToken(expected: string | undefined, given: string | undefined): boolean {
  if (!expected || expected.length < 16 || !given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given.replace(/^Bearer\s+/i, ""));
  return a.length === b.length && timingSafeEqual(a, b);
}
