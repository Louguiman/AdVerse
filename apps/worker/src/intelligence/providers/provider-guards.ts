import type { ProviderQuotaInput } from './types';

export interface ProviderGuardState {
  requestTimestamps: number[];
  failures: number;
  openedUntil: number;
}

const guardStates = new Map<string, ProviderGuardState>();

export function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

function envName(suffix: string, providerId: string): string {
  return `${providerId.toUpperCase().replace(/[^A-Z0-9_]/g, '_')}${suffix}`;
}

export function getProviderGuard(providerId: string): ProviderGuardState {
  let state = guardStates.get(providerId);
  if (!state) {
    state = { requestTimestamps: [], failures: 0, openedUntil: 0 };
    guardStates.set(providerId, state);
  }
  return state;
}

export function resetProviderGuardsForTests(): void {
  guardStates.clear();
}

function resetRateWindow(state: ProviderGuardState, now: number, windowMs: number): void {
  while (state.requestTimestamps.length > 0 && now - state.requestTimestamps[0] > windowMs) {
    state.requestTimestamps.shift();
  }
}

export function assertProviderQuota(providerId: string, now = Date.now()): void {
  const maxPerMinute = envInt(envName('_MAX_REQUESTS_PER_MINUTE', providerId), 30);
  if (maxPerMinute <= 0) return;
  const state = getProviderGuard(providerId);
  resetRateWindow(state, now, 60_000);
  if (state.requestTimestamps.length >= maxPerMinute) {
    throw new Error(`${providerId} quota exceeded`);
  }
  state.requestTimestamps.push(now);
}

export function assertProviderCircuit(providerId: string, now = Date.now()): void {
  const state = getProviderGuard(providerId);
  if (state.openedUntil > now) {
    throw new Error(`${providerId} circuit open`);
  }
}

export function recordProviderSuccess(providerId: string): void {
  const state = getProviderGuard(providerId);
  state.failures = 0;
  state.openedUntil = 0;
}

export function recordProviderFailure(providerId: string, now = Date.now()): void {
  const state = getProviderGuard(providerId);
  state.failures += 1;
  const threshold = envInt(envName('_CIRCUIT_FAILURES', providerId), 5);
  if (threshold > 0 && state.failures >= threshold) {
    const cooldownMs = envInt(envName('_CIRCUIT_COOLDOWN_MS', providerId), 60_000);
    state.openedUntil = now + cooldownMs;
  }
}

export interface ProviderQuotaEnforcer {
  check(now?: number): void;
}

export function createProviderQuotaEnforcer(quota: ProviderQuotaInput): ProviderQuotaEnforcer {
  const timestamps: number[] = [];
  let cost = 0;
  return {
    check(now: number = Date.now()): void {
      while (timestamps.length > 0 && now - timestamps[0] > 60_000) {
        timestamps.shift();
      }
      if (timestamps.length >= quota.maxRequests) {
        throw new Error(`${quota.providerId} quota exceeded`);
      }
      if (cost + 1 > quota.maxCost) {
        throw new Error(`${quota.providerId} cost cap exceeded`);
      }
      timestamps.push(now);
      cost += 1;
    },
  };
}

const quotaEnforcers = new Map<string, ProviderQuotaEnforcer>();

export function getProviderQuotaEnforcer(quota: ProviderQuotaInput): ProviderQuotaEnforcer {
  let enforcer = quotaEnforcers.get(quota.providerId);
  if (!enforcer) {
    enforcer = createProviderQuotaEnforcer(quota);
    quotaEnforcers.set(quota.providerId, enforcer);
  }
  return enforcer;
}

export function resetProviderQuotaEnforcersForTests(): void {
  quotaEnforcers.clear();
}
