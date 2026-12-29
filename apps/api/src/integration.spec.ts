import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppDataSource, seedWorkspaceRoles } from '@adverse/database';
import { AppModule } from './app.module';
import { hashPassword } from './common/auth/password';
import { MetricsMiddleware } from './common/middleware/metrics.middleware';
import { RequestContextMiddleware } from './common/middleware/request-context.middleware';

async function req(base: string, path: string, init?: RequestInit) {
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const text = await res.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: res.status, body, headers: res.headers };
}

async function main() {
  process.env.AGENTS_ENABLED = 'true';
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  app.use(new MetricsMiddleware().use.bind(new MetricsMiddleware()));
  app.use(new RequestContextMiddleware().use.bind(new RequestContextMiddleware()));
  app.use((_req: any, res: any, next: any) => { res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('x-frame-options', 'DENY'); next(); });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidUnknownValues: true }));
  await app.listen(0);
  const base = await app.getUrl();

  try {
    const health = await req(base, '/api/v1/health');
    assert.equal(health.status, 200);
    const healthSlo = await req(base, '/api/v1/health/slo');
    assert.equal(healthSlo.status, 200);
    assert.ok((healthSlo.body as { objectives: unknown[] }).objectives.length >= 4);
    const healthHeaders = await fetch(`${base}/api/v1/health`);
    assert.equal(healthHeaders.headers.get('x-request-id') !== null, true);
    assert.equal(healthHeaders.headers.get('x-content-type-options'), 'nosniff');
    const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';
    const traced = await fetch(`${base}/api/v1/health`, {
      headers: { traceparent: `00-${traceId}-00f067aa0ba902b7-01` },
    });
    assert.equal(traced.status, 200);
    assert.equal(traced.headers.get('x-trace-id'), traceId);
    assert.equal(healthHeaders.headers.get('x-frame-options'), 'DENY');
    const metrics = await fetch(`${base}/api/v1/metrics`);
    assert.equal(metrics.status, 200);
    const metricsText = await metrics.text();
    assert.match(metricsText, /http_server_requests_total\{method="GET",path="\/api\/v1\/health",status="200"\} \d+/);
    assert.match(metricsText, /http_server_request_duration_seconds_count\{method="GET",path="\/api\/v1\/health",status="200"\} \d+/);

    // bootstrap may already be done; both are acceptable
    const boot = await req(base, '/api/v1/auth/bootstrap', {
      method: 'POST',
      body: JSON.stringify({
        email: 'admin@adverse.local',
        password: 'ChangeMe123!',
        fullName: 'ADVERSE Admin',
        workspaceName: 'ADVERSE Internal',
        workspaceSlug: 'adverse-internal',
      }),
    });
    assert.ok(boot.status === 201 || boot.status === 409);

    const login = await req(base, '/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@adverse.local', password: 'ChangeMe123!' }),
    });
    assert.equal(login.status, 201);
    const loginBody = login.body as { accessToken: string; refreshToken: string; user: { email: string } };
    assert.equal(loginBody.user.email, 'admin@adverse.local');
    assert.ok(loginBody.accessToken.length > 20);
    assert.ok(loginBody.refreshToken.includes('.'));

    const me = await req(base, '/api/v1/auth/me', {
      headers: { authorization: `Bearer ${loginBody.accessToken}` },
    });
    assert.equal(me.status, 200);
    const meBody = me.body as { memberships: Array<{ workspaceId: string; role: string }> };
    assert.ok(meBody.memberships.length >= 1);
    const workspaceId = meBody.memberships[0].workspaceId;
    assert.equal(meBody.memberships[0].role, 'owner');

    const refresh = await req(base, '/api/v1/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: loginBody.refreshToken }),
    });
    assert.equal(refresh.status, 201);
    const refreshBody = refresh.body as { accessToken: string; refreshToken: string };
    assert.ok(refreshBody.refreshToken !== loginBody.refreshToken);

    // old refresh token should be rejected (rotation)
    const refreshOld = await req(base, '/api/v1/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: loginBody.refreshToken }),
    });
    assert.equal(refreshOld.status, 401);

    const switched = await req(base, '/api/v1/auth/switch-workspace', {
      method: 'POST',
      headers: { authorization: `Bearer ${refreshBody.accessToken}` },
      body: JSON.stringify({ workspaceId }),
    });
    assert.equal(switched.status, 201);
    const switchedBody = switched.body as { accessToken: string; workspace: { id: string; role: string } };
    assert.ok(switchedBody.accessToken.length > 20);
    assert.equal(switchedBody.workspace.id, workspaceId);

    const workspaces = await req(base, '/api/v1/workspaces', {
      headers: { authorization: `Bearer ${switchedBody.accessToken}` },
    });
    assert.equal(workspaces.status, 200);

    const authz = { authorization: `Bearer ${switchedBody.accessToken}` }; // workspace context from token
    const slug = `it-portfolio-${Date.now()}`;
    const portfolio = await req(base, '/api/v1/portfolios', {
      method: 'POST',
      headers: authz,
      body: JSON.stringify({ name: 'IT Portfolio', slug, description: 'integration test' }),
    });
    assert.equal(portfolio.status, 201);
    const portfolioBody = portfolio.body as { id: string };
    const ds = AppDataSource.isInitialized ? AppDataSource : await AppDataSource.initialize();
    const agent = await req(base, '/api/v1/agents', { method:'POST', headers: authz, body: JSON.stringify({ key:`trend-scout-${Date.now()}`, name:'Trend Scout', category:'discovery' }) });
    assert.equal(agent.status, 201);
    const agentBody = agent.body as { id: string; status: string };

    const idemKey = `it-idem-${randomUUID()}`;
    const idemBody = JSON.stringify({ name: 'Idempotent Portfolio', slug: `it-idem-${Date.now()}`, description: 'first' });
    const idemHeaders = { 'content-type': 'application/json', ...authz, 'Idempotency-Key': idemKey };
    const idemFirst = await fetch(`${base}/api/v1/portfolios`, { method: 'POST', headers: idemHeaders, body: idemBody });
    assert.equal(idemFirst.status, 201);
    const idemFirstBody = await idemFirst.json();
    const idemReplay = await fetch(`${base}/api/v1/portfolios`, { method: 'POST', headers: idemHeaders, body: idemBody });
    assert.equal(idemReplay.status, 201);
    assert.equal(idemReplay.headers.get('x-idempotent-replay'), 'true');
    assert.deepEqual(await idemReplay.json(), idemFirstBody);
    const idemConflict = await fetch(`${base}/api/v1/portfolios`, {
      method: 'POST',
      headers: idemHeaders,
      body: JSON.stringify({ name: 'Idempotent Portfolio', slug: `it-idem-${Date.now()}`, description: 'different' }),
    });
    assert.equal(idemConflict.status, 409);

    const portfolios = await req(base, '/api/v1/portfolios', { headers: authz });
    assert.equal(portfolios.status, 200);
    assert.ok(Array.isArray(portfolios.body));
    const totalCount = Number(portfolios.headers.get('x-total-count'));
    assert.ok(Number.isInteger(totalCount) && totalCount >= 2);
    assert.equal(portfolios.headers.get('x-limit'), '50');
    assert.equal(portfolios.headers.get('x-offset'), '0');
    assert.equal(portfolios.headers.get('x-has-more'), 'false');
    const firstPage = await req(base, '/api/v1/portfolios?limit=1&offset=0&sort=name&order=asc', { headers: authz });
    assert.equal(firstPage.status, 200);
    assert.equal((firstPage.body as unknown[]).length, 1);
    assert.equal(firstPage.headers.get('x-total-count'), String(totalCount));
    assert.equal(firstPage.headers.get('x-has-more'), 'true');
    assert.equal(firstPage.headers.get('x-next-offset'), '1');
    const secondPage = await req(base, '/api/v1/portfolios?limit=1&offset=1&sort=name&order=asc', { headers: authz });
    assert.equal(secondPage.status, 200);
    assert.equal((secondPage.body as unknown[]).length, 1);
    assert.notDeepEqual(firstPage.body, secondPage.body);
    const invalidSort = await req(base, '/api/v1/portfolios?sort=passwordHash', { headers: authz });
    assert.equal(invalidSort.status, 400);
    const invalidLimit = await req(base, '/api/v1/portfolios?limit=0', { headers: authz });
    assert.equal(invalidLimit.status, 400);

    const asset = await req(base, '/api/v1/assets', {
      method: 'POST',
      headers: authz,
      body: JSON.stringify({ portfolioId: portfolioBody.id, name: 'IT Asset', slug: `it-asset-${Date.now()}`, type: 'blog' }),
    });
    assert.equal(asset.status, 201);

    const opp = await req(base, '/api/v1/opportunities', {
      method: 'POST',
      headers: authz,
      body: JSON.stringify({ title: 'AI tools', slug: `ai-tools-${Date.now()}`, market: 'US', language: 'en' }),
    });
    assert.equal(opp.status, 201);
    const oppBody = opp.body as { id: string };

    const scored = await req(base, `/api/v1/opportunities/${oppBody.id}/score`, {
      method: 'POST',
      headers: authz,
      body: JSON.stringify({ demandScore: 80, monetizationScore: 70, competitionScore: 60, intentScore: 75, executionScore: 85, fitScore: 90, confidenceScore: 80, overrideReason: 'Analyst calibrated confidence in integration test' }),
    });
    assert.equal(scored.status, 201);
    assert.equal((scored.body as { scoringVersion: string }).scoringVersion, '1.0.0');

    // signal -> convert
    const src = await req(base, '/api/v1/signal-sources', { method:'POST', headers: authz, body: JSON.stringify({ key:`manual-${Date.now()}`, name:'Manual', type:'manual' }) });
    assert.equal(src.status, 201);
    const srcBody = src.body as { id: string };
    const badTypeSrc = await req(base, '/api/v1/signal-sources', { method:'POST', headers: authz, body: JSON.stringify({ key:`bad-type-${Date.now()}`, name:'Bad', type:'unknown-source' }) });
    assert.equal(badTypeSrc.status, 400);
    const badEngineSrc = await req(base, '/api/v1/signal-sources', { method:'POST', headers: authz, body: JSON.stringify({ key:`bad-engine-${Date.now()}`, name:'Bad', type:'serpapi-search', config:{ engine:'bing' } }) });
    assert.equal(badEngineSrc.status, 400);
    const secretInConfigSrc = await req(base, '/api/v1/signal-sources', { method:'POST', headers: authz, body: JSON.stringify({ key:`secret-cfg-${Date.now()}`, name:'Bad', type:'serpapi-search', config:{ apiKey:'raw-secret' } }) });
    assert.equal(secretInConfigSrc.status, 400);
    const unknownKeySrc = await req(base, '/api/v1/signal-sources', { method:'POST', headers: authz, body: JSON.stringify({ key:`unknown-key-${Date.now()}`, name:'Bad', type:'manual', config:{ engine:'google' } }) });
    assert.equal(unknownKeySrc.status, 400);
    const serpSrc = await req(base, '/api/v1/signal-sources', { method:'POST', headers: authz, body: JSON.stringify({ key:`serp-news-${Date.now()}`, name:'Serp News', type:'serpapi-search', config:{ engine:'google_news' } }) });
    assert.equal(serpSrc.status, 201);
    const serpSrcBody = serpSrc.body as { id: string; config: { engine?: string } };
    assert.equal(serpSrcBody.config.engine, 'google_news');
    const badCollectProvider = await req(base, '/api/v1/signals/collect', { method:'POST', headers: authz, body: JSON.stringify({ provider:'unknown-source', query:'ai tools' }) });
    assert.equal(badCollectProvider.status, 400);
    const missingSerpQuery = await req(base, '/api/v1/signals/collect', { method:'POST', headers: authz, body: JSON.stringify({ provider:'serpapi-search' }) });
    assert.equal(missingSerpQuery.status, 400);
    const sourceCollect = await req(base, `/api/v1/signal-sources/${serpSrcBody.id}/collect`, { method:'POST', headers: authz, body: JSON.stringify({ query:'ai tools' }) });
    assert.equal(sourceCollect.status, 201);
    const mismatchedOverrideCollect = await req(base, '/api/v1/signals/collect', { method:'POST', headers: authz, body: JSON.stringify({ sourceId:serpSrcBody.id, provider:'mock-search', query:'ai tools' }) });
    assert.equal(mismatchedOverrideCollect.status, 400);

    const signal = await req(base, '/api/v1/signals', { method:'POST', headers: authz, body: JSON.stringify({ sourceId: srcBody.id, signalType:'search_trend', title:'AI website builders', observedAt:new Date().toISOString() }) });
    assert.equal(signal.status, 201);
    const signalBody = signal.body as { id: string };
    const converted = await req(base, `/api/v1/signals/${signalBody.id}/convert`, { method:'POST', headers: authz, body: JSON.stringify({ title:'AI Website Builders', slug:`ai-builders-${Date.now()}`, market:'US' }) });
    assert.equal(converted.status, 201);

    // topic/keyword/cluster
    const topic = await req(base, '/api/v1/topics', { method:'POST', headers: authz, body: JSON.stringify({ name:'AI Tools', slug:`ai-tools-topic-${Date.now()}` }) });
    assert.equal(topic.status, 201);
    const kwTerm = `best ai website builder ${Date.now()}`;
    const kw = await req(base, '/api/v1/keywords', { method:'POST', headers: authz, body: JSON.stringify({ term: kwTerm, language:'en', country:'US', intent:'commercial' }) });
    assert.equal(kw.status, 201);
    const kwBody = kw.body as { id: string };
    const metric = await req(base, `/api/v1/keywords/${kwBody.id}/metrics`, { method:'POST', headers: authz, body: JSON.stringify({ source:'test', observedOn:'2026-12-01', searchVolume:1200, difficulty:42.5, cpc:3.2, currency:'USD' }) });
    assert.equal(metric.status, 201);
    const cluster = await req(base, '/api/v1/keyword-clusters', { method:'POST', headers: authz, body: JSON.stringify({ name:'AI Builder', slug:`ai-builder-${Date.now()}`, intent:'commercial', language:'en' }) });
    assert.equal(cluster.status, 201);
    const clusterBody = cluster.body as { id: string };
    const item = await req(base, `/api/v1/keyword-clusters/${clusterBody.id}/items`, { method:'POST', headers: authz, body: JSON.stringify({ keywordId: kwBody.id }) });
    assert.equal(item.status, 201);

    // evidence + review
    const evidence = await req(base, `/api/v1/opportunities/${oppBody.id}/evidence`, { method:'POST', headers: authz, body: JSON.stringify({ evidenceType:'search_demand', claim:'Growing demand', sourceName:'test', verificationStatus:'estimated', observedAt:new Date().toISOString() }) });
    assert.equal(evidence.status, 201);

    const evOpp = await req(base, '/api/v1/opportunities', { method:'POST', headers: authz, body: JSON.stringify({ title: `Evidence DQ ${Date.now()}`, slug: `ev-dq-${Date.now()}`, market: 'US', language: 'en' }) });
    assert.equal(evOpp.status, 201);
    const evOppId = (evOpp.body as { id: string }).id;
    const badVerification = await req(base, `/api/v1/opportunities/${evOppId}/evidence`, { method:'POST', headers: authz, body: JSON.stringify({ evidenceType:'search_demand', claim:'Bad status', verificationStatus:'bogus' }) });
    assert.equal(badVerification.status, 400);
    const badUrl = await req(base, `/api/v1/opportunities/${evOppId}/evidence`, { method:'POST', headers: authz, body: JSON.stringify({ evidenceType:'search_demand', claim:'Bad url', sourceUrl:'javascript:alert(1)' }) });
    assert.equal(badUrl.status, 400);
    const badExpiry = await req(base, `/api/v1/opportunities/${evOppId}/evidence`, { method:'POST', headers: authz, body: JSON.stringify({ evidenceType:'search_demand', claim:'Expired', observedAt:'2026-12-01T00:00:00Z', expiresAt:'2026-12-02T00:00:00Z' }) });
    assert.equal(badExpiry.status, 400);
    const badSignalRef = await req(base, `/api/v1/opportunities/${evOppId}/evidence`, { method:'POST', headers: authz, body: JSON.stringify({ evidenceType:'search_demand', claim:'Bad signal', signalId:randomUUID() }) });
    assert.equal(badSignalRef.status, 404);
    const signalEvidence = await req(base, `/api/v1/opportunities/${evOppId}/evidence`, { method:'POST', headers: authz, body: JSON.stringify({ evidenceType:'search_trend', claim:'Signal-backed demand', signalId:signalBody.id, verificationStatus:'verified' }) });
    assert.equal(signalEvidence.status, 201);
    const signalEvidenceBody = signalEvidence.body as { id: string; contentHash: string; payload: { provenance: { signalId: string | null } } };
    assert.match(signalEvidenceBody.contentHash, /^[0-9a-f]{64}$/);
    assert.equal(signalEvidenceBody.payload.provenance.signalId, signalBody.id);
    const dedupEvidence = await req(base, `/api/v1/opportunities/${evOppId}/evidence`, { method:'POST', headers: authz, body: JSON.stringify({ evidenceType:'search_trend', claim:'  Signal-backed   demand ', signalId:signalBody.id, verificationStatus:'verified' }) });
    assert.equal(dedupEvidence.status, 201);
    const dedupBody = dedupEvidence.body as { id: string; deduped: boolean };
    assert.equal(dedupBody.deduped, true);
    assert.equal(dedupBody.id, signalEvidenceBody.id);
    const freshScore = await req(base, `/api/v1/opportunities/${evOppId}/score`, { method:'POST', headers: authz, body: JSON.stringify({ demandScore:80, monetizationScore:70, competitionScore:60, intentScore:75, executionScore:85, fitScore:90 }) });
    assert.equal(freshScore.status, 201);
    const freshScoreBody = freshScore.body as { factors: { evidenceCount: number; verifiedEvidenceCount: number; stale: boolean; expiredEvidenceExcluded: boolean } };
    assert.equal(freshScoreBody.factors.evidenceCount, 1);
    assert.equal(freshScoreBody.factors.verifiedEvidenceCount, 1);
    assert.equal(freshScoreBody.factors.stale, false);
    assert.equal(freshScoreBody.factors.expiredEvidenceExcluded, true);
    await AppDataSource.query(`UPDATE opportunity_evidence SET expires_at = now() + interval '1 second' WHERE id = $1`, [signalEvidenceBody.id]);
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const expiredScore = await req(base, `/api/v1/opportunities/${evOppId}/score`, { method:'POST', headers: authz, body: JSON.stringify({ demandScore:80, monetizationScore:70, competitionScore:60, intentScore:75, executionScore:85, fitScore:90 }) });
    assert.equal(expiredScore.status, 201);
    const expiredScoreBody = expiredScore.body as { confidenceScore: string; factors: { evidenceCount: number; stale: boolean } };
    assert.equal(expiredScoreBody.factors.evidenceCount, 0);
    assert.equal(expiredScoreBody.factors.stale, true);
    assert.equal(Number(expiredScoreBody.confidenceScore), 20);
    const expiringEv = await req(base, `/api/v1/opportunities/${evOppId}/evidence`, { method:'POST', headers: authz, body: JSON.stringify({ evidenceType:'search_demand', claim:'Temporary evidence', expiresAt:new Date(Date.now() + 3600_000).toISOString() }) });
    assert.equal(expiringEv.status, 201);
    const evList = await req(base, `/api/v1/opportunities/${evOppId}/evidence`, { headers: authz });
    assert.equal(evList.status, 200);
    const evListBody = evList.body as Array<{ id: string; freshness: { expired: boolean } }>;
    assert.equal(evListBody.find((e) => e.id === signalEvidenceBody.id)?.freshness.expired, true);
    assert.ok(evListBody.every((e) => typeof e.freshness?.expired === 'boolean'));

    const evExport = await req(base, `/api/v1/opportunities/${evOppId}/evidence/export`, { headers: authz });
    assert.equal(evExport.status, 200);
    const evExportBody = evExport.body as { format: string; version: number; workspaceId: string; opportunityId: string; count: number; total: number; truncated: boolean; evidence: Array<{ contentHash: string; claim: string; observedAt: string }> };
    assert.equal(evExportBody.format, 'adverse.evidence-export');
    assert.equal(evExportBody.version, 1);
    assert.equal(evExportBody.workspaceId, workspaceId);
    assert.equal(evExportBody.opportunityId, evOppId);
    assert.equal(evExportBody.count, 2);
    assert.equal(evExportBody.truncated, false);
    assert.ok(evExportBody.evidence.every((item) => /^[0-9a-f]{64}$/.test(item.contentHash) && typeof item.claim === 'string'));

    const reImportSame = await req(base, `/api/v1/opportunities/${evOppId}/evidence/import`, { method:'POST', headers: authz, body: JSON.stringify(evExportBody) });
    assert.equal(reImportSame.status, 201);
    const reImportSameBody = reImportSame.body as { imported: number; deduped: number; skipped: number };
    assert.deepEqual({ imported: reImportSameBody.imported, deduped: reImportSameBody.deduped, skipped: reImportSameBody.skipped }, { imported: 0, deduped: 1, skipped: 1 });

    const importTargetOpp = await req(base, '/api/v1/opportunities', { method:'POST', headers: authz, body: JSON.stringify({ title: `Evidence Import Target ${Date.now()}`, slug: `ev-import-${Date.now()}`, market: 'US', language: 'en' }) });
    assert.equal(importTargetOpp.status, 201);
    const importTargetId = (importTargetOpp.body as { id: string }).id;
    const activeExportedItem = evExportBody.evidence.find((item) => item.contentHash === (expiringEv.body as { contentHash: string }).contentHash);
    assert.ok(activeExportedItem);
    const signalImportItem = {
      evidenceType: 'search_trend',
      claim: `Imported signal evidence ${Date.now()}`,
      signalId: signalBody.id,
      verificationStatus: 'verified',
      sourceUrl: null,
      observedAt: new Date().toISOString(),
      expiresAt: null,
      payload: { provenance: { origin: 'spoofed' } },
    };
    const expiredImportItem = {
      evidenceType: 'search_demand',
      claim: 'Expired imported claim',
      observedAt: new Date(Date.now() - 2 * 86400_000).toISOString(),
      expiresAt: new Date(Date.now() - 86400_000).toISOString(),
    };
    const mixedBody = { format: 'adverse.evidence-export', version: 1, exportedAt: new Date().toISOString(), workspaceId, opportunityId: evOppId, evidence: [activeExportedItem, signalImportItem, expiredImportItem] };
    const mixedImport = await req(base, `/api/v1/opportunities/${importTargetId}/evidence/import`, { method:'POST', headers: authz, body: JSON.stringify(mixedBody) });
    assert.equal(mixedImport.status, 201, JSON.stringify(mixedImport.body));
    const mixedImportBody = mixedImport.body as { imported: number; deduped: number; skipped: number; results: Array<{ status: string; reason: string | null }> };
    assert.deepEqual({ imported: mixedImportBody.imported, deduped: mixedImportBody.deduped, skipped: mixedImportBody.skipped }, { imported: 2, deduped: 0, skipped: 1 });
    assert.match(mixedImportBody.results[2].reason ?? '', /future/);

    const replayImport = await req(base, `/api/v1/opportunities/${importTargetId}/evidence/import`, { method:'POST', headers: authz, body: JSON.stringify(mixedBody) });
    assert.equal(replayImport.status, 201);
    const replayImportBody = replayImport.body as { imported: number; deduped: number; skipped: number };
    assert.deepEqual({ imported: replayImportBody.imported, deduped: replayImportBody.deduped, skipped: replayImportBody.skipped }, { imported: 0, deduped: 2, skipped: 1 });

    const importedList = await req(base, `/api/v1/opportunities/${importTargetId}/evidence`, { headers: authz });
    const importedRows = importedList.body as Array<{ signalId: string | null; payload: { provenance: { origin: string } } }>;
    assert.equal(importedRows.length, 2);
    const importedSignalRow = importedRows.find((r) => r.signalId === signalBody.id);
    assert.ok(importedSignalRow);
    assert.equal(importedSignalRow.payload.provenance.origin, 'import');

    const badImportFormat = await req(base, `/api/v1/opportunities/${importTargetId}/evidence/import`, { method:'POST', headers: authz, body: JSON.stringify({ ...mixedBody, format: 'other' }) });
    assert.equal(badImportFormat.status, 400);
    const badImportVersion = await req(base, `/api/v1/opportunities/${importTargetId}/evidence/import`, { method:'POST', headers: authz, body: JSON.stringify({ ...mixedBody, version: 2 }) });
    assert.equal(badImportVersion.status, 400);
    const emptyImport = await req(base, `/api/v1/opportunities/${importTargetId}/evidence/import`, { method:'POST', headers: authz, body: JSON.stringify({ ...mixedBody, evidence: [] }) });
    assert.equal(emptyImport.status, 400);
    const oversizedImport = await req(base, `/api/v1/opportunities/${importTargetId}/evidence/import`, { method:'POST', headers: authz, body: JSON.stringify({ ...mixedBody, evidence: Array.from({ length: 201 }, () => activeExportedItem) }) });
    assert.equal(oversizedImport.status, 400);
    const nestedBadStatusImport = await req(base, `/api/v1/opportunities/${importTargetId}/evidence/import`, { method:'POST', headers: authz, body: JSON.stringify({ ...mixedBody, evidence: [{ evidenceType: 'search_demand', claim: 'x', verificationStatus: 'bogus' }] }) });
    assert.equal(nestedBadStatusImport.status, 400);
    assert.equal((await req(base, `/api/v1/opportunities/${randomUUID()}/evidence/export`, { headers: authz })).status, 404);
    assert.equal((await req(base, `/api/v1/opportunities/${randomUUID()}/evidence/import`, { method:'POST', headers: authz, body: JSON.stringify(mixedBody) })).status, 404);
    const review = await req(base, `/api/v1/opportunities/${oppBody.id}/reviews`, { method:'POST', headers: authz, body: JSON.stringify({ decision:'approved', rationale:'Strong signal' }) });
    assert.equal(review.status, 201);
    const estimate = await req(base, `/api/v1/opportunities/${oppBody.id}/estimates`, { method:'POST', headers: authz, body: JSON.stringify({ metricKey:'monthly_revenue', value:'1200.0000', unit:'USD', currencyCode:'USD', scenario:'base', assumptions:{ source:'test' } }) });
    assert.equal(estimate.status, 201);
    const competitor = await req(base, `/api/v1/opportunities/${oppBody.id}/competitors`, { method:'POST', headers: authz, body: JSON.stringify({ competitor:'example.com', competitorType:'direct', observedAt:new Date().toISOString(), metrics:{ traffic: 1000 } }) });
    assert.equal(competitor.status, 201);
    const proposal = await req(base, `/api/v1/opportunities/${oppBody.id}/launch-proposal`, { method:'POST', headers: authz, body: JSON.stringify({ portfolioId: portfolioBody.id, name:'AI Tools Site', slug:`ai-tools-site-prop-${Date.now()}`, plan:{ channel:'seo' } }) });
    if (proposal.status !== 201) console.error('PROPOSAL_FAIL', proposal);
    assert.equal(proposal.status, 201);
    const proposalBody = proposal.body as { proposal: { id: string; status: string } };

    const prematureLaunch = await req(base, `/api/v1/opportunities/${oppBody.id}/launch`, {
      method: 'POST',
      headers: authz,
      body: JSON.stringify({ portfolioId: portfolioBody.id, name: 'AI Tools Site', slug: `ai-tools-site-premature-${Date.now()}`, proposalId: proposalBody.proposal.id }),
    });
    assert.equal(prematureLaunch.status, 400);

    const approvedProposal = await req(base, `/api/v1/opportunities/${oppBody.id}/launch-proposals/${proposalBody.proposal.id}/approve`, { method: 'POST', headers: authz });
    assert.equal(approvedProposal.status, 201);
    assert.equal((approvedProposal.body as { proposal: { status: string } }).proposal.status, 'approved');

    const launchKey = `launch-it-${Date.now()}`;
    const launchPayload = { portfolioId: portfolioBody.id, name: 'AI Tools Site', slug: `ai-tools-site-${Date.now()}`, proposalId: proposalBody.proposal.id };
    const launched = await req(base, `/api/v1/opportunities/${oppBody.id}/launch`, {
      method: 'POST',
      headers: { ...authz, 'idempotency-key': launchKey },
      body: JSON.stringify(launchPayload),
    });
    assert.equal(launched.status, 201);
    const launchedBody = launched.body as { asset: { id: string; portfolioId: string }; launchProposalId: string; alreadyLaunched: boolean };
    assert.equal(launchedBody.asset.portfolioId, portfolioBody.id);
    assert.equal(launchedBody.alreadyLaunched, false);
    assert.equal(launchedBody.launchProposalId, proposalBody.proposal.id);

    const headerReplay = await req(base, `/api/v1/opportunities/${oppBody.id}/launch`, {
      method: 'POST',
      headers: { ...authz, 'idempotency-key': launchKey },
      body: JSON.stringify(launchPayload),
    });
    assert.equal(headerReplay.headers.get('x-idempotent-replay'), 'true');
    assert.equal((headerReplay.body as { asset: { id: string } }).asset.id, launchedBody.asset.id);

    const domainReplay = await req(base, `/api/v1/opportunities/${oppBody.id}/launch`, {
      method: 'POST',
      headers: authz,
      body: JSON.stringify(launchPayload),
    });
    assert.equal(domainReplay.status, 201);
    const domainReplayBody = domainReplay.body as { asset: { id: string }; alreadyLaunched: boolean };
    assert.equal(domainReplayBody.asset.id, launchedBody.asset.id);
    assert.equal(domainReplayBody.alreadyLaunched, true);
    const collectReq = await req(base, '/api/v1/signals/collect', { method:'POST', headers: authz, body: JSON.stringify({ provider:'mock-search', query:'ai website builder', marketCode:'US', locale:'en', limit:2, idempotencyKey:`it-${Date.now()}` }) });
    assert.equal(collectReq.status, 201);
    const evalReq = await req(base, `/api/v1/opportunities/${oppBody.id}/evaluate`, { method:'POST', headers: authz, body: JSON.stringify({ modelVersion:'worker-v1' }) });
    assert.equal(evalReq.status, 201);
    const jobs = await req(base, '/api/v1/intelligence/jobs', { headers: authz });
    assert.equal(jobs.status, 200);
    assert.ok(Array.isArray(jobs.body));
    const jobsBody = jobs.body as Array<{ id: string; status: string }>;
    const cancelTarget = jobsBody[0];
    const cancelled = await req(base, `/api/v1/intelligence/jobs/${cancelTarget.id}/cancel`, { method:'POST', headers: authz });
    assert.equal(cancelled.status, 201);
    const cancelledBody = cancelled.body as { cancelled: boolean; status: string };
    assert.equal(cancelledBody.cancelled, true);
    const retry = await req(base, `/api/v1/intelligence/jobs/${cancelTarget.id}/retry`, { method:'POST', headers: authz });
    assert.equal(retry.status, 201);
    const retryBody = retry.body as { accepted: boolean; eventId: string };
    assert.equal(retryBody.accepted, true);
    assert.ok(retryBody.eventId.length > 10);
    const deadLetters = await req(base, '/api/v1/intelligence/dead-letters?limit=5&offset=0', { headers: authz });
    assert.equal(deadLetters.status, 200);
    assert.ok(Array.isArray(deadLetters.body));
    assert.equal(deadLetters.headers.get('x-limit'), '5');
    assert.ok(Number(deadLetters.headers.get('x-total-count')) >= 0);
    const replay = await req(base, '/api/v1/intelligence/dead-letters/replay', { method:'POST', headers: authz, body: JSON.stringify({ limit: 10 }) });
    assert.equal(replay.status, 201);
    const replayBody = replay.body as { replayed: number };
    assert.equal(typeof replayBody.replayed, 'number');
    const enrich = await req(base, `/api/v1/keywords/${kwBody.id}/enrich`, { method:'POST', headers: authz, body: JSON.stringify({}) });
    assert.equal(enrich.status, 201);
    const analyze = await req(base, `/api/v1/opportunities/${oppBody.id}/analyze-competitors`, { method:'POST', headers: authz, body: JSON.stringify({}) });
    assert.equal(analyze.status, 201);
    const estimateMarket = await req(base, `/api/v1/opportunities/${oppBody.id}/estimate-market`, { method:'POST', headers: authz, body: JSON.stringify({}) });
    assert.equal(estimateMarket.status, 201);
    const oppDetail = await req(base, `/api/v1/opportunities/${oppBody.id}`, { headers: authz });
    assert.equal(oppDetail.status, 200);

    // new OI endpoints
    const imported = await req(base, '/api/v1/keywords/import', { method:'POST', headers: authz, body: JSON.stringify({ items:[{ term: kwTerm, language:'en', country:'US' }, { term:`imported kw ${Date.now()}`, language:'en', country:'US', intent:'informational' }] }) });
    assert.equal(imported.status, 201);
    const importedBody = imported.body as { created: number; deduped: number };
    assert.equal(importedBody.deduped >= 1, true);
    const recalc = await req(base, `/api/v1/keyword-clusters/${clusterBody.id}/recalculate`, { method:'POST', headers: authz, body: JSON.stringify({}) });
    assert.equal(recalc.status, 201);
    const enrichOpp = await req(base, `/api/v1/opportunities/${oppBody.id}/enrich`, { method:'POST', headers: authz, body: JSON.stringify({}) });
    assert.equal(enrichOpp.status, 201);
    const signal2 = await req(base, '/api/v1/signals', { method:'POST', headers: authz, body: JSON.stringify({ sourceId: srcBody.id, signalType:'search_trend', title:'Archive me', observedAt:new Date().toISOString() }) });
    assert.equal(signal2.status, 201);
    const signal2Body = signal2.body as { id: string };
    const archived = await req(base, `/api/v1/signals/${signal2Body.id}/archive`, { method:'POST', headers: authz, body: JSON.stringify({ reason:'test' }) });
    assert.equal(archived.status, 201);
    const convertArchived = await req(base, `/api/v1/signals/${signal2Body.id}/convert`, { method:'POST', headers: authz, body: JSON.stringify({ title:'Nope', slug:`nope-${Date.now()}` }) });
    assert.equal(convertArchived.status, 400);

    // domain attach (required before publish)
    const domain = await req(base, `/api/v1/assets/${launchedBody.asset.id}/domains`, { method:'POST', headers: authz, body: JSON.stringify({ hostname:`test-${Date.now()}.example.com`, domainType:'primary', isPrimary:true }) });
    assert.equal(domain.status, 201);
    const domainBody = domain.body as { id: string; hostname: string };

    // asset factory: theme/config/page/publish + public resolve
    const theme = await req(base, '/api/v1/asset-themes', { method:'POST', headers: authz, body: JSON.stringify({ key:`editorial-${Date.now()}`, name:'Editorial', assetType:'blog', isDefault:true, tokens:{ brand:'#111' } }) });
    if (theme.status !== 201) console.error('THEME_FAIL', theme.body);
    assert.equal(theme.status, 201);
    const themeBody = theme.body as { id: string };
    const cfg = await req(base, `/api/v1/assets/${launchedBody.asset.id}/config-versions`, { method:'POST', headers: authz, body: JSON.stringify({ themeId: themeBody.id, siteConfig:{ locale:'en' }, seoConfig:{ title:'AI Tools' }, contentPlan:{ sections:['home'] }, config:{ hero:'AI Tools' } }) });
    assert.equal(cfg.status, 201);
    // config validation: unknown theme and missing config payload are rejected
    const invalidTheme = await req(base, `/api/v1/assets/${launchedBody.asset.id}/config-versions`, { method:'POST', headers: authz, body: JSON.stringify({ themeId: randomUUID(), config:{ hero:'nope' } }) });
    assert.equal(invalidTheme.status, 404);
    const invalidConfig = await req(base, `/api/v1/assets/${launchedBody.asset.id}/config-versions`, { method:'POST', headers: authz, body: JSON.stringify({ siteConfig:{ locale:'en' } }) });
    assert.equal(invalidConfig.status, 400);
    const page = await req(base, `/api/v1/assets/${launchedBody.asset.id}/pages`, { method:'POST', headers: authz, body: JSON.stringify({ slug:'home', title:'Home', pageType:'home', status:'published', content:{ blocks:[{ type:'hero', title:'AI Tools' }] }, sortOrder:0 }) });
    assert.equal(page.status, 201);
    const publishBeforeVerify = await req(base, `/api/v1/assets/${launchedBody.asset.id}/publish`, { method:'POST', headers: authz, body: JSON.stringify({ label:'v1' }) });
    assert.equal(publishBeforeVerify.status, 400);
    const verify = await req(base, `/api/v1/domains/${domainBody.id}/verify`, { method:'POST', headers: authz });
    assert.equal(verify.status, 201);
    const published = await req(base, `/api/v1/assets/${launchedBody.asset.id}/publish`, { method:'POST', headers: authz, body: JSON.stringify({ label:'v1' }) });
    assert.equal(published.status, 201);
    const publishedBody = published.body as { id: string; configVersion: number; isActive: boolean };
    assert.equal(publishedBody.isActive, true);
    const cfg2 = await req(base, `/api/v1/assets/${launchedBody.asset.id}/config-versions`, { method:'POST', headers: authz, body: JSON.stringify({ config:{ hero:'AI Tools v2' } }) });
    assert.equal(cfg2.status, 201);
    const published2 = await req(base, `/api/v1/assets/${launchedBody.asset.id}/publish`, { method:'POST', headers: authz, body: JSON.stringify({ label:'v2' }) });
    assert.equal(published2.status, 201);
    const rollback = await req(base, `/api/v1/assets/${launchedBody.asset.id}/rollback`, { method:'POST', headers: authz, body: JSON.stringify({ publicationId: publishedBody.id }) });
    assert.equal(rollback.status, 201);
    const factory = await req(base, `/api/v1/assets/${launchedBody.asset.id}/factory`, { headers: authz });
    assert.equal(factory.status, 200);
    // publish gates: config version required first, then a verified domain
    const gateAsset = await req(base, '/api/v1/assets', { method:'POST', headers: authz, body: JSON.stringify({ portfolioId: portfolioBody.id, name:'Gate Asset', slug:`gate-asset-${Date.now()}`, type:'blog' }) });
    assert.equal(gateAsset.status, 201);
    const gateAssetBody = gateAsset.body as { id: string };
    const publishNoConfig = await req(base, `/api/v1/assets/${gateAssetBody.id}/publish`, { method:'POST', headers: authz, body: JSON.stringify({}) });
    assert.equal(publishNoConfig.status, 400);
    const gateCfg = await req(base, `/api/v1/assets/${gateAssetBody.id}/config-versions`, { method:'POST', headers: authz, body: JSON.stringify({ config:{ hero:'gate' } }) });
    assert.equal(gateCfg.status, 201);
    const publishNoDomain = await req(base, `/api/v1/assets/${gateAssetBody.id}/publish`, { method:'POST', headers: authz, body: JSON.stringify({}) });
    assert.equal(publishNoDomain.status, 400);
    // public resolve by verified domain (use actual domain created earlier)
    const domainHost = domainBody.hostname;
    const resolved = await req(base, `/api/v1/public/site/resolve?host=${encodeURIComponent(domainHost)}`);
    assert.equal(resolved.status, 200);
    const resolvedBody = resolved.body as { hostname: string; assetId: string; publication: { isActive?: boolean; configVersion: number }; monetization?: { placements?: unknown[] } };
    assert.equal(resolvedBody.hostname, domainHost);
    assert.equal(resolvedBody.assetId, launchedBody.asset.id);
    assert.equal(resolvedBody.publication.configVersion, 1);
    assert.deepEqual(resolvedBody.monetization?.placements ?? [], []);
    const unknown = await req(base, `/api/v1/public/site/resolve?host=unknown.example.com`);
    assert.equal(unknown.status, 404);


    // cross-workspace isolation (Asset Factory)
    const appDs = app.get(DataSource);
    // rollback/versioning audit assertions
    const assetAudit = await appDs.transaction(async (m) => {
      await m.query(`SELECT set_config('app.workspace_id',$1,true)`, [workspaceId]);
      return m.query(`SELECT action FROM audit_logs WHERE workspace_id=$1 AND resource_type='asset' AND resource_id=$2`, [workspaceId, launchedBody.asset.id]);
    });
    const assetAuditActions = (assetAudit as Array<{ action: string }>).map((r) => r.action);
    assert.ok(assetAuditActions.includes('asset.config_versioned'));
    assert.ok(assetAuditActions.includes('asset.published'));
    assert.ok(assetAuditActions.includes('asset.rollback'));
    const evAudit = await appDs.transaction(async (m) => {
      await m.query(`SELECT set_config('app.workspace_id',$1,true)`, [workspaceId]);
      return m.query(`SELECT action FROM audit_logs WHERE workspace_id=$1 AND resource_id=$2`, [workspaceId, importTargetId]);
    });
    const evAuditActions = (evAudit as Array<{ action: string }>).map((r) => r.action);
    assert.ok(evAuditActions.includes('opportunity.evidence_imported'));
    const email2 = `it2-${Date.now()}@example.com`;
    const password2 = 'ChangeMe123!';
    const ws2Id = randomUUID();
    const user2Id = randomUUID();
    await appDs.query(`INSERT INTO workspaces (id,name,slug,type) VALUES ($1,$2,$3,'internal')`, [ws2Id, 'WS2', `ws2-${Date.now()}`]);
    await appDs.transaction(async (m) => {
      await m.query(`SELECT set_config('app.workspace_id',$1,true)`, [ws2Id]);
      await seedWorkspaceRoles(m, ws2Id);
    });
    await appDs.query(`INSERT INTO users (id,email,full_name,status,email_verified_at) VALUES ($1,$2,$3,'active',now())`, [user2Id, email2, 'IT2']);
    await appDs.query(`INSERT INTO auth_identities (user_id,provider,provider_subject,password_hash) VALUES ($1,'password',$2,$3)`, [user2Id, email2, hashPassword(password2)]);
    const role2 = await appDs.query(`SELECT id FROM workspace_roles WHERE workspace_id=$1 AND key='owner' LIMIT 1`, [ws2Id]);
    await appDs.query(`INSERT INTO workspace_members (workspace_id,user_id,role_id,status) VALUES ($1,$2,$3,'active')`, [ws2Id, user2Id, role2[0].id]);
    const login2 = await req(base, '/api/v1/auth/login', { method:'POST', body: JSON.stringify({ email: email2, password: password2 }) });
    assert.equal(login2.status, 201);
    const login2Body = login2.body as { accessToken: string };
    const switched2 = await req(base, '/api/v1/auth/switch-workspace', { method:'POST', headers: { authorization: `Bearer ${login2Body.accessToken}` }, body: JSON.stringify({ workspaceId: ws2Id }) });
    assert.equal(switched2.status, 201);
    const switched2Body = switched2.body as { accessToken: string };
    const authz2 = { authorization: `Bearer ${switched2Body.accessToken}` };
    const cross = await req(base, `/api/v1/assets/${launchedBody.asset.id}/factory`, { headers: authz2 });
    assert.equal(cross.status, 404);
    const mismatch = await req(base, `/api/v1/assets/${launchedBody.asset.id}/factory`, { headers: { authorization: `Bearer ${switchedBody.accessToken}`, 'x-workspace-id': ws2Id } });
    assert.equal(mismatch.status, 403);
    const crossAgent = await req(base, `/api/v1/agents/${agentBody.id}`, { headers: authz2 });
    assert.equal(crossAgent.status, 404);
    const crossAgentVersion = await req(base, `/api/v1/agents/${agentBody.id}/versions`, { method:'POST', headers: authz2, body: JSON.stringify({}) });
    assert.equal(crossAgentVersion.status, 404);

    // permission-negative checks (analyst role is read-only)
    const ws3Id = randomUUID();
    const user3Id = randomUUID();
    const email3 = `it3-${Date.now()}@example.com`;
    await appDs.query(`INSERT INTO workspaces (id,name,slug,type) VALUES ($1,$2,$3,'internal')`, [ws3Id, 'WS3', `ws3-${Date.now()}`]);
    await appDs.transaction(async (m) => {
      await m.query(`SELECT set_config('app.workspace_id',$1,true)`, [ws3Id]);
      await seedWorkspaceRoles(m, ws3Id);
    });
    await appDs.query(`INSERT INTO users (id,email,full_name,status,email_verified_at) VALUES ($1,$2,$3,'active',now())`, [user3Id, email3, 'IT3']);
    await appDs.query(`INSERT INTO auth_identities (user_id,provider,provider_subject,password_hash) VALUES ($1,'password',$2,$3)`, [user3Id, email3, hashPassword(password2)]);
    const analystRole = await appDs.query(`SELECT id FROM workspace_roles WHERE workspace_id=$1 AND key='analyst' LIMIT 1`, [ws3Id]);
    await appDs.query(`INSERT INTO workspace_members (workspace_id,user_id,role_id,status) VALUES ($1,$2,$3,'active')`, [ws3Id, user3Id, analystRole[0].id]);
    const login3 = await req(base, '/api/v1/auth/login', { method:'POST', body: JSON.stringify({ email: email3, password: password2 }) });
    assert.equal(login3.status, 201);
    const switched3 = await req(base, '/api/v1/auth/switch-workspace', { method:'POST', headers: { authorization: `Bearer ${(login3.body as { accessToken: string }).accessToken}` }, body: JSON.stringify({ workspaceId: ws3Id }) });
    assert.equal(switched3.status, 201);
    const analystAuthz = { authorization: `Bearer ${(switched3.body as { accessToken: string }).accessToken}` };
    // read allowed for agent registry (agents.read)
    assert.equal((await req(base, '/api/v1/agents', { headers: analystAuthz })).status, 200);
    assert.equal((await req(base, '/api/v1/agents/tools', { headers: analystAuthz })).status, 200);
    assert.equal((await req(base, '/api/v1/agents/model-policies', { headers: analystAuthz })).status, 200);
    // workspace-level reads still denied (analyst lacks workspace.read)
    assert.equal((await req(base, '/api/v1/portfolios', { headers: analystAuthz })).status, 403);
    assert.equal((await req(base, '/api/v1/assets', { headers: analystAuthz })).status, 403);
    // manage denied
    assert.equal((await req(base, '/api/v1/portfolios', { method:'POST', headers: analystAuthz, body: JSON.stringify({ name:'Nope', slug:`nope-${Date.now()}` }) })).status, 403);
    assert.equal((await req(base, '/api/v1/assets', { method:'POST', headers: analystAuthz, body: JSON.stringify({ portfolioId: portfolioBody.id, name:'Nope', slug:`nope-asset-${Date.now()}`, type:'blog' }) })).status, 403);
    assert.equal((await req(base, '/api/v1/agents', { method:'POST', headers: analystAuthz, body: JSON.stringify({ key:`nope-agent-${Date.now()}`, name:'Nope' }) })).status, 403);
    assert.equal((await req(base, '/api/v1/agents/tools', { method:'POST', headers: analystAuthz, body: JSON.stringify({ key:`nope-tool-${Date.now()}`, name:'Nope' }) })).status, 403);
    assert.equal((await req(base, '/api/v1/agents/model-policies', { method:'POST', headers: analystAuthz, body: JSON.stringify({ key:`nope-policy-${Date.now()}`, name:'Nope', provider:'mock', model:'mock-v1' }) })).status, 403);
    // registry is workspace-scoped for the analyst too
    assert.equal((await req(base, `/api/v1/agents/${agentBody.id}`, { headers: analystAuthz })).status, 404);

    // guard: missing workspace context
    const noWs = await req(base, '/api/v1/portfolios', { headers: { authorization: `Bearer ${refreshBody.accessToken}` } });
    assert.equal(noWs.status, 403);



    // logout
    const logout = await req(base, '/api/v1/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: refreshBody.refreshToken }),
    });
    assert.equal(logout.status, 201);

    const refreshAfterLogout = await req(base, '/api/v1/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: refreshBody.refreshToken }),
    });
    assert.equal(refreshAfterLogout.status, 401);

    console.log('integration spec: OK');
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
