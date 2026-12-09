/**
 * Token bucket limiter so we stay under a vendor's documented limit instead of
 * discovering it through 429s (e.g. Planhat ~ 200 req/min, Salesforce daily API caps).
 */
export class TokenBucket {
  private tokens: number;
  private last: number;

  constructor(
    private capacity: number,
    private refillPerSec: number,
    private now: () => number = Date.now,
  ) {
    this.tokens = capacity;
    this.last = now();
  }

  private refill() {
    const t = this.now();
    this.tokens = Math.min(this.capacity, this.tokens + ((t - this.last) / 1000) * this.refillPerSec);
    this.last = t;
  }

  /** ms to wait before a token is available (0 = go now). Consumes the token. */
  take(): number {
    this.refill();
    if (this.tokens >= 1) {
      this.tokens -= 1;
      return 0;
    }
    const wait = ((1 - this.tokens) / this.refillPerSec) * 1000;
    this.tokens -= 1;
    return wait;
  }

  async acquire() {
    const wait = this.take();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  }
}
