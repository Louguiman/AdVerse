export class BudgetExceededError extends Error {
  constructor(
    public readonly limitMicros: bigint,
    public readonly committedMicros: bigint,
    public readonly requestedMicros: bigint,
  ) {
    super('AI budget exceeded');
    this.name = 'BudgetExceededError';
  }
}

export interface BudgetGuard {
  reserve(estimatedMicros: bigint): void;
  settle(estimatedMicros: bigint, actualMicros: bigint): void;
  release(estimatedMicros: bigint): void;
  spentMicros(): bigint;
}

/**
 * In-memory budget guard using integer micro-USD (BigInt) to avoid float drift.
 * Reservations are held for the duration of a model call and settled with the
 * actual usage cost.
 */
export class InMemoryBudgetGuard implements BudgetGuard {
  private spent = 0n;
  private reserved = 0n;

  constructor(private readonly limitMicros: bigint) {
    if (limitMicros < 0n) throw new Error('budget limit must be non-negative');
  }

  reserve(estimatedMicros: bigint): void {
    const committed = this.spent + this.reserved;
    if (committed + estimatedMicros > this.limitMicros) {
      throw new BudgetExceededError(this.limitMicros, committed, estimatedMicros);
    }
    this.reserved += estimatedMicros;
  }

  settle(estimatedMicros: bigint, actualMicros: bigint): void {
    this.reserved -= estimatedMicros;
    if (this.reserved < 0n) this.reserved = 0n;
    this.spent += actualMicros;
  }

  release(estimatedMicros: bigint): void {
    this.reserved -= estimatedMicros;
    if (this.reserved < 0n) this.reserved = 0n;
  }

  spentMicros(): bigint {
    return this.spent;
  }

  reservedMicros(): bigint {
    return this.reserved;
  }
}
