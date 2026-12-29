import 'reflect-metadata';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { EVIDENCE_STALE_AFTER_MS, assessEvidenceFreshness, computeEvidenceConfidence, computeEvidenceContentHash } from '@adverse/database';
import { assertValidEvidenceExpiry, normalizeEvidenceContentHash, validateEvidenceDraft } from './evidence-policy';
import type { CreateEvidenceDto } from './dto/create-evidence.dto';

function expectBadRequest(fn: () => unknown, match?: RegExp): void {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  assert.ok(caught instanceof BadRequestException, `expected BadRequestException${match ? ` matching ${match}` : ''}`);
  if (match) assert.match(String(caught.message), match);
}

const NOW = new Date('2026-12-27T12:00:00.000Z');
const baseDto = { evidenceType: 'search_demand', claim: 'Growing demand' } satisfies Partial<CreateEvidenceDto> as CreateEvidenceDto;

function run() {
  assert.equal(computeEvidenceContentHash({ evidenceType: 'search_demand', claim: 'Growing  demand' }), computeEvidenceContentHash({ evidenceType: 'Search_Demand', claim: ' growing demand ', sourceUrl: null }));
  const hash = computeEvidenceContentHash({ evidenceType: 'search_demand', claim: 'Growing demand' });
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.notEqual(hash, computeEvidenceContentHash({ evidenceType: 'search_demand', claim: 'Different claim' }));

  const empty = computeEvidenceConfidence({ evidenceCount: 0, verifiedCount: 0, estimateCount: 0, latestObservedAt: null, now: NOW });
  assert.deepEqual(empty, { confidence: 20, stale: true, ageDays: null, stalePenalty: 10 });

  const fresh = computeEvidenceConfidence({ evidenceCount: 2, verifiedCount: 1, estimateCount: 1, latestObservedAt: new Date(NOW.getTime() - 2 * 24 * 3600 * 1000), now: NOW });
  assert.deepEqual(fresh, { confidence: 57, stale: false, ageDays: 2, stalePenalty: 0 });

  const stale = computeEvidenceConfidence({ evidenceCount: 2, verifiedCount: 1, estimateCount: 1, latestObservedAt: new Date(NOW.getTime() - 46 * 24 * 3600 * 1000), now: NOW });
  assert.equal(stale.stale, true);
  assert.equal(stale.stalePenalty, 10);
  assert.equal(stale.confidence, 47);

  const high = computeEvidenceConfidence({ evidenceCount: 50, verifiedCount: 50, estimateCount: 50, latestObservedAt: NOW, now: NOW });
  assert.equal(high.confidence, 100);

  const freshQuality = assessEvidenceFreshness({ observedAt: new Date(NOW.getTime() - 2 * 24 * 3600 * 1000), expiresAt: new Date(NOW.getTime() + 3600_000) }, NOW);
  assert.deepEqual(freshQuality, { expired: false, stale: false, ageDays: 2 });
  const expiredQuality = assessEvidenceFreshness({ observedAt: NOW, expiresAt: NOW }, NOW);
  assert.deepEqual(expiredQuality, { expired: true, stale: true, ageDays: 0 });
  const oldQuality = assessEvidenceFreshness({ observedAt: new Date(NOW.getTime() - EVIDENCE_STALE_AFTER_MS - 1000) }, NOW);
  assert.equal(oldQuality.expired, false);
  assert.equal(oldQuality.stale, true);

  const valid = validateEvidenceDraft({ ...baseDto, verificationStatus: 'estimated', sourceUrl: 'https://example.com/report', observedAt: '2026-12-27T11:00:00Z', expiresAt: '2026-12-28T11:00:00Z' }, NOW);
  assert.equal(valid.verificationStatus, 'estimated');
  assert.equal(valid.sourceUrl, 'https://example.com/report');
  assert.equal(valid.observedAt.toISOString(), '2026-12-27T11:00:00.000Z');
  assert.equal(valid.contentHash, null);
  assert.equal(validateEvidenceDraft({ ...baseDto }).verificationStatus, 'unverified');

  expectBadRequest(() => validateEvidenceDraft({ ...baseDto, verificationStatus: 'bogus' }, NOW), /unsupported verificationStatus/);
  expectBadRequest(() => validateEvidenceDraft({ ...baseDto, sourceUrl: 'javascript:alert(1)' }, NOW), /http or https/);
  expectBadRequest(() => validateEvidenceDraft({ ...baseDto, sourceUrl: 'not a url' }, NOW), /valid http/);
  expectBadRequest(() => validateEvidenceDraft({ ...baseDto, sourceUrl: `https://example.com/${'a'.repeat(2000)}` }, NOW), /at most 2000/);
  expectBadRequest(() => validateEvidenceDraft({ ...baseDto, excerpt: 'x'.repeat(20001) }, NOW), /at most 20000/);
  expectBadRequest(() => validateEvidenceDraft({ ...baseDto, contentHash: 'not-a-hash' }, NOW), /64-character hex sha256/);
  assert.equal(normalizeEvidenceContentHash(hash.toUpperCase()), hash);

  expectBadRequest(() => validateEvidenceDraft({ ...baseDto, observedAt: '2026-12-27T12:10:00Z' }, NOW), /5 minutes in the future/);
  assert.ok(validateEvidenceDraft({ ...baseDto, observedAt: '2026-12-27T12:04:00Z' }, NOW));
  expectBadRequest(() => validateEvidenceDraft({ ...baseDto, observedAt: '2026-12-27T10:00:00Z', expiresAt: '2026-12-27T09:59:00Z' }, NOW), /after observedAt/);
  expectBadRequest(() => validateEvidenceDraft({ ...baseDto, observedAt: '2026-12-27T10:00:00Z', expiresAt: '2026-12-27T11:00:00Z' }, NOW), /in the future/);
  expectBadRequest(() => validateEvidenceDraft({ ...baseDto, observedAt: '2026-12-27T11:00:00Z', expiresAt: '2026-12-27T11:00:00Z' }, NOW), /after observedAt/);
  expectBadRequest(() => assertValidEvidenceExpiry(new Date(NOW.getTime() + 3600_000), new Date(NOW.getTime() + 7200_000), NOW), /after observedAt/);

  console.log('evidence-policy spec: OK');
}

run();
