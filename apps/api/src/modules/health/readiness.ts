export type ReadinessCheck = () => Promise<void>;

const checks: ReadinessCheck[] = [];

export function registerReadinessCheck(check: ReadinessCheck): void {
  checks.push(check);
}

export function clearReadinessChecks(): void {
  checks.length = 0;
}

export async function runReadinessChecks(): Promise<void> {
  for (const check of checks) await check();
}
