export interface CircuitBreakerOptions {
  failureThreshold?: number;
  cooldownMs?: number;
  now?: () => number;
}

type BreakerState = 'closed' | 'open' | 'half-open';

interface Entry {
  failures: number;
  openedAt: number | null;
  state: BreakerState;
}

/**
 * Minimal per-key circuit breaker. In `half-open` state a single probe request
 * is allowed; success closes the breaker, failure re-opens it.
 */
export class CircuitBreaker {
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;
  private readonly entries = new Map<string, Entry>();

  constructor(options: CircuitBreakerOptions = {}) {
    this.failureThreshold = options.failureThreshold ?? 3;
    this.cooldownMs = options.cooldownMs ?? 30_000;
    this.now = options.now ?? Date.now;
  }

  canRequest(key: string): boolean {
    const entry = this.entries.get(key);
    if (!entry) return true;
    if (entry.state === 'closed') return true;
    if (entry.state === 'open') {
      if (entry.openedAt !== null && this.now() - entry.openedAt >= this.cooldownMs) {
        entry.state = 'half-open';
        return true;
      }
      return false;
    }
    return false;
  }

  onSuccess(key: string): void {
    this.entries.set(key, { failures: 0, openedAt: null, state: 'closed' });
  }

  onFailure(key: string): void {
    const entry = this.entries.get(key) ?? { failures: 0, openedAt: null, state: 'closed' as BreakerState };
    entry.failures += 1;
    if (entry.state === 'half-open' || entry.failures >= this.failureThreshold) {
      entry.state = 'open';
      entry.openedAt = this.now();
    }
    this.entries.set(key, entry);
  }

  state(key: string): BreakerState {
    return this.entries.get(key)?.state ?? 'closed';
  }
}
