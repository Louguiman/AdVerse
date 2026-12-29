import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { computeEvidenceContentHash, type OpportunityEvidence } from '@adverse/database';
import { ImportEvidenceDto } from './dto/import-evidence.dto';
import { EVIDENCE_EXPORT_FORMAT, EVIDENCE_EXPORT_MAX_ITEMS, EVIDENCE_EXPORT_VERSION, buildEvidenceExportItem, toImportEvidenceDraft } from './evidence-export';

async function run() {
  const observedAt = new Date('2026-12-20T10:00:00.000Z');
  const baseRow: OpportunityEvidence = {
    id: randomUUID(),
    workspaceId: randomUUID(),
    opportunityId: randomUUID(),
    signalId: randomUUID(),
    evidenceType: 'search_demand',
    title: 'Fallback title',
    sourceUrl: 'https://example.com/report',
    sourceName: 'Example',
    excerpt: 'Fallback excerpt',
    contentHash: null,
    verificationStatus: 'estimated',
    observedAt,
    expiresAt: null,
    createdAt: observedAt,
    payload: {},
  };

  const backfilled = buildEvidenceExportItem(baseRow);
  assert.equal(backfilled.claim, 'Fallback title');
  assert.equal(backfilled.observedAt, '2026-12-20T10:00:00.000Z');
  assert.equal(backfilled.expiresAt, null);
  assert.match(backfilled.contentHash, /^[0-9a-f]{64}$/);
  assert.equal(backfilled.contentHash, computeEvidenceContentHash({ evidenceType: 'search_demand', claim: 'Fallback title', sourceUrl: baseRow.sourceUrl, sourceName: 'Example' }));

  const withClaim: OpportunityEvidence = {
    ...baseRow,
    contentHash: 'A'.repeat(64),
    payload: { claim: 'Canonical claim', provenance: { origin: 'signal' } },
  };
  const built = buildEvidenceExportItem(withClaim);
  assert.equal(built.claim, 'Canonical claim');
  assert.equal(built.contentHash, 'a'.repeat(64));

  const draft = toImportEvidenceDraft({
    evidenceType: 'search_demand',
    claim: 'Claim',
    title: null,
    sourceUrl: null,
    sourceName: null,
    excerpt: null,
    contentHash: null,
    expiresAt: null,
    observedAt: '2026-12-20T10:00:00.000Z',
  });
  assert.equal(draft.title, undefined);
  assert.equal(draft.sourceUrl, undefined);
  assert.equal(draft.expiresAt, undefined);
  assert.equal(draft.claim, 'Claim');

  const validEnvelope = {
    format: EVIDENCE_EXPORT_FORMAT,
    version: EVIDENCE_EXPORT_VERSION,
    workspaceId: randomUUID(),
    opportunityId: randomUUID(),
    evidence: [{ ...built, expiresAt: null }],
    unexpectedField: 'stripped',
  };
  const parsed = plainToInstance(ImportEvidenceDto, validEnvelope, { excludeExtraneousValues: false });
  const errors = await validate(parsed, { whitelist: true, forbidUnknownValues: true });
  assert.deepEqual(errors, [], JSON.stringify(errors));
  assert.equal((parsed as unknown as Record<string, unknown>).unexpectedField, undefined);
  assert.equal(parsed.evidence[0].signalId, withClaim.signalId);

  const badVersion = await validate(plainToInstance(ImportEvidenceDto, { ...validEnvelope, version: 2 }));
  assert.ok(badVersion.some((e) => e.property === 'version'));

  const badFormat = await validate(plainToInstance(ImportEvidenceDto, { ...validEnvelope, format: 'other' }));
  assert.ok(badFormat.some((e) => e.property === 'format'));

  const emptyItems = await validate(plainToInstance(ImportEvidenceDto, { ...validEnvelope, evidence: [] }));
  assert.ok(emptyItems.some((e) => e.property === 'evidence'));

  const tooMany = await validate(plainToInstance(ImportEvidenceDto, { ...validEnvelope, evidence: Array.from({ length: EVIDENCE_EXPORT_MAX_ITEMS + 1 }, () => validEnvelope.evidence[0]) }));
  assert.ok(tooMany.some((e) => e.property === 'evidence'));

  const badNestedStatus = await validate(plainToInstance(ImportEvidenceDto, { ...validEnvelope, evidence: [{ evidenceType: 'search_demand', claim: 'ok', verificationStatus: 'admin' }] }));
  assert.equal(badNestedStatus.length > 0, true);

  const badNestedHash = await validate(plainToInstance(ImportEvidenceDto, { ...validEnvelope, evidence: [{ evidenceType: 'search_demand', claim: 'ok', contentHash: 'zz' }] }));
  assert.equal(badNestedHash.length > 0, true);

  console.log('evidence-export spec: OK');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
