const SCALE = 6;
const FACTOR = 10n ** BigInt(SCALE);

export function toScaled(value: string): bigint {
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(value);
  if (!match) throw new Error(`Invalid decimal amount: ${value}`);
  return BigInt(match[1]) * FACTOR + BigInt((match[2] ?? '').padEnd(SCALE, '0'));
}

export function fromScaled(value: bigint): string {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = absolute / FACTOR;
  const fraction = (absolute % FACTOR).toString().padStart(SCALE, '0');
  return `${negative ? '-' : ''}${whole}.${fraction}`;
}

export function multiplyQuantity(unitAmount: string, quantity: number): string {
  return fromScaled(toScaled(unitAmount) * BigInt(quantity));
}

export function sumDecimals(values: string[]): string {
  return fromScaled(values.reduce((total, value) => total + toScaled(value), 0n));
}
