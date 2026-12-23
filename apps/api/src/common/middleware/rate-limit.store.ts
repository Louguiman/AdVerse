export interface RateLimitDecision {
  count: number;
  resetAt: number;
}

export interface RateLimitStore {
  take(key: string, windowMs: number): Promise<RateLimitDecision>;
  ping?(): Promise<void>;
  close?(): Promise<void>;
}

export class InMemoryRateLimitStore implements RateLimitStore {
  private readonly buckets = new Map<string, RateLimitDecision>();

  async take(key: string, windowMs: number): Promise<RateLimitDecision> {
    const now = Date.now();
    const bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      const created = { count: 1, resetAt: now + windowMs };
      this.buckets.set(key, created);
      this.prune(now);
      return created;
    }
    bucket.count += 1;
    return bucket;
  }

  private prune(now: number): void {
    if (this.buckets.size < 5000) return;
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key);
    }
  }
}
