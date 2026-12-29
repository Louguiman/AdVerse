import { BadRequestException } from '@nestjs/common';
import { EVIDENCE_FUTURE_TOLERANCE_MS, EVIDENCE_VERIFICATION_STATUSES, type EvidenceVerificationStatus } from '@adverse/database';
import type { CreateEvidenceDto } from './dto/create-evidence.dto';

const CONTENT_HASH_PATTERN = /^[0-9a-f]{64}$/;
const MAX_SOURCE_URL_LENGTH = 2000;
const MAX_EXCERPT_LENGTH = 20000;

export function assertValidEvidenceExpiry(expiresAt: Date | null, observedAt: Date, now = new Date()): void {
  if (!expiresAt) return;
  if (expiresAt.getTime() <= observedAt.getTime()) {
    throw new BadRequestException('expiresAt must be after observedAt');
  }
  if (expiresAt.getTime() <= now.getTime()) {
    throw new BadRequestException('expiresAt must be in the future');
  }
}

export function normalizeEvidenceContentHash(value: string): string {
  const normalized = value.trim().toLowerCase();
  if (!CONTENT_HASH_PATTERN.test(normalized)) {
    throw new BadRequestException('contentHash must be a 64-character hex sha256 digest');
  }
  return normalized;
}

export function validateEvidenceDraft(dto: CreateEvidenceDto, now = new Date()): {
  verificationStatus: EvidenceVerificationStatus;
  observedAt: Date;
  expiresAt: Date | null;
  sourceUrl: string | null;
  contentHash: string | null;
} {
  const verificationStatus = (dto.verificationStatus ?? 'unverified') as EvidenceVerificationStatus;
  if (!(EVIDENCE_VERIFICATION_STATUSES as readonly string[]).includes(verificationStatus)) {
    throw new BadRequestException(`unsupported verificationStatus: ${verificationStatus}`);
  }

  let sourceUrl: string | null = null;
  if (dto.sourceUrl !== undefined && dto.sourceUrl !== null && dto.sourceUrl !== '') {
    const trimmed = dto.sourceUrl.trim();
    if (trimmed.length > MAX_SOURCE_URL_LENGTH) {
      throw new BadRequestException(`sourceUrl must be at most ${MAX_SOURCE_URL_LENGTH} characters`);
    }
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new BadRequestException('sourceUrl must be a valid http(s) URL');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new BadRequestException('sourceUrl must use http or https');
    }
    sourceUrl = parsed.toString();
  }

  if (dto.excerpt !== undefined && dto.excerpt.length > MAX_EXCERPT_LENGTH) {
    throw new BadRequestException(`excerpt must be at most ${MAX_EXCERPT_LENGTH} characters`);
  }

  const observedAt = dto.observedAt ? new Date(dto.observedAt) : new Date(now.getTime());
  if (Number.isNaN(observedAt.getTime())) throw new BadRequestException('observedAt must be a valid ISO timestamp');
  if (observedAt.getTime() > now.getTime() + EVIDENCE_FUTURE_TOLERANCE_MS) {
    throw new BadRequestException('observedAt must not be more than 5 minutes in the future');
  }

  const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
  if (expiresAt && Number.isNaN(expiresAt.getTime())) throw new BadRequestException('expiresAt must be a valid ISO timestamp');
  assertValidEvidenceExpiry(expiresAt, observedAt, now);

  return {
    verificationStatus,
    observedAt,
    expiresAt,
    sourceUrl,
    contentHash: dto.contentHash ? normalizeEvidenceContentHash(dto.contentHash) : null,
  };
}
