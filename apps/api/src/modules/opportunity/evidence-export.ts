import { computeEvidenceContentHash, type OpportunityEvidence } from '@adverse/database';
import type { CreateEvidenceDto } from './dto/create-evidence.dto';
import type { ImportEvidenceItemDto } from './dto/import-evidence.dto';

export const EVIDENCE_EXPORT_FORMAT = 'adverse.evidence-export';
export const EVIDENCE_EXPORT_VERSION = 1;
export const EVIDENCE_EXPORT_MAX_ITEMS = 200;

const SHA256_HEX = /^[0-9a-f]{64}$/i;

export interface EvidenceExportItem {
  evidenceType: string;
  claim: string;
  title: string | null;
  sourceUrl: string | null;
  sourceName: string | null;
  excerpt: string | null;
  contentHash: string;
  verificationStatus: string;
  observedAt: string;
  expiresAt: string | null;
  signalId: string | null;
  payload: Record<string, unknown>;
}

export function resolveExportContentHash(row: Pick<OpportunityEvidence, 'contentHash' | 'evidenceType' | 'sourceUrl' | 'sourceName'>, claim: string): string {
  if (row.contentHash && SHA256_HEX.test(row.contentHash)) return row.contentHash.toLowerCase();
  return computeEvidenceContentHash({ evidenceType: row.evidenceType, claim, sourceUrl: row.sourceUrl, sourceName: row.sourceName });
}

export function buildEvidenceExportItem(row: OpportunityEvidence): EvidenceExportItem {
  const payloadClaim = row.payload && typeof row.payload.claim === 'string' && row.payload.claim.trim() ? row.payload.claim : null;
  const claim = payloadClaim
    ?? (row.title && row.title.trim() ? row.title : null)
    ?? (row.excerpt && row.excerpt.trim() ? row.excerpt : null)
    ?? 'untitled evidence';
  return {
    evidenceType: row.evidenceType,
    claim,
    title: row.title,
    sourceUrl: row.sourceUrl,
    sourceName: row.sourceName,
    excerpt: row.excerpt,
    contentHash: resolveExportContentHash(row, claim),
    verificationStatus: row.verificationStatus,
    observedAt: new Date(row.observedAt).toISOString(),
    expiresAt: row.expiresAt ? new Date(row.expiresAt).toISOString() : null,
    signalId: row.signalId,
    payload: row.payload ?? {},
  };
}

export function toImportEvidenceDraft(item: ImportEvidenceItemDto): CreateEvidenceDto {
  return {
    evidenceType: item.evidenceType,
    claim: item.claim,
    title: item.title ?? undefined,
    sourceUrl: item.sourceUrl ?? undefined,
    sourceName: item.sourceName ?? undefined,
    excerpt: item.excerpt ?? undefined,
    contentHash: item.contentHash ?? undefined,
    verificationStatus: item.verificationStatus,
    observedAt: item.observedAt,
    expiresAt: item.expiresAt ?? undefined,
    payload: item.payload,
  };
}
