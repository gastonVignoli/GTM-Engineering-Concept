/**
 * Remembers processed event ids so webhook redeliveries (Salesforce and Planhat both retry)
 * don't create duplicate tasks. In-memory LRU here; use Redis / a DB unique index in production.
 */
export class IdempotencyCache {
  private seen = new Map<string, number>();
  constructor(private max = 10_000) {}

  /** Returns true the first time an id is seen. */
  firstTime(id: string): boolean {
    if (this.seen.has(id)) return false;
    this.seen.set(id, Date.now());
    if (this.seen.size > this.max) {
      const oldest = this.seen.keys().next().value;
      if (oldest !== undefined) this.seen.delete(oldest);
    }
    return true;
  }
}
