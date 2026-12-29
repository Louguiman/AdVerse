import { createHash } from 'node:crypto';

export const EVIDENCE_VERIFICATION_STATUSES = ['unverified', 'estimated', 'provider', 'verified', 'rejected'] as const;
export type EvidenceVerificationStatus = (typeof EVIDENCE_VERIFICATION_STATUSES)[number];

export const EVIDENCE_STALE_AFTER_DAYS = 45;
export const EVIDENCE_STALE_AFTER_MS = EVIDENCE_STALE_AFTER_DAYS * 24 * 60 * 60 * 1000;
export const EVIDENCE_STALE_PENALTY = 10;
export const EVIDENCE_FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function computeEvidenceContentHash(input: {
  evidenceType: string;
  claim: string;
  sourceUrl?: string | null;
  sourceName?: string | null;
}): string {
  const canonical = JSON.stringify([
    input.evidenceType.trim().toLowerCase(),
    input.claim.trim().replace(/\s+/g, ' ').toLowerCase(),
    (input.sourceUrl ?? '').trim(),
    (input.sourceName ?? '').trim().toLowerCase(),
  ]);
  return createHash('sha256').update(canonical).digest('hex');
}

export function computeEvidenceConfidence(input: {
  evidenceCount: number;
  verifiedCount: number;
  estimateCount: number;
  latestObservedAt: Date | string | null;
  staleAfterDays?: number;
  now?: Date;
}): { confidence: number; stale: boolean; ageDays: number | null; stalePenalty: number } {
  const now = input.now ?? new Date();
  const latestTime = input.latestObservedAt ? new Date(input.latestObservedAt).getTime() : NaN;
  const ageMs = Number.isFinite(latestTime) ? now.getTime() - latestTime : null;
  const staleAfterMs = (input.staleAfterDays ?? EVIDENCE_STALE_AFTER_DAYS) * DAY_MS;
  const stale = ageMs === null || ageMs > staleAfterMs;
  const stalePenalty = stale ? EVIDENCE_STALE_PENALTY : 0;
  const base = 30 + input.evidenceCount * 8 + input.verifiedCount * 6 + input.estimateCount * 5;
  return {
    confidence: clamp(Math.round(base - stalePenalty), 0, 100),
    stale,
    ageDays: ageMs === null ? null : Number(Math.max(0, ageMs / DAY_MS).toFixed(2)),
    stalePenalty,
  };
}

export function assessEvidenceFreshness(
  input: { observedAt: Date | string; expiresAt?: Date | string | null },
  now = new Date(),
): { expired: boolean; stale: boolean; ageDays: number | null } {
  const observedTime = new Date(input.observedAt).getTime();
  const expiresTime = input.expiresAt ? new Date(input.expiresAt).getTime() : null;
  const expired = expiresTime !== null && Number.isFinite(expiresTime) && expiresTime <= now.getTime();
  if (!Number.isFinite(observedTime)) return { expired, stale: true, ageDays: null };
  const ageMs = now.getTime() - observedTime;
  return {
    expired,
    stale: expired || ageMs > EVIDENCE_STALE_AFTER_MS,
    ageDays: Number(Math.max(0, ageMs / DAY_MS).toFixed(2)),
  };
}
