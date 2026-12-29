import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AppDataSource } from '@adverse/database';
import { bootstrapOwner, req, startIntegrationApp, switchWorkspace } from './harness';

interface FactorySnapshot {
  template: { key: string };
  capabilities: unknown[];
  media: unknown[];
  contentItems: unknown[];
  seoRecords: unknown[];
  qualityChecks: unknown[];
  domain: { hostname: string };
}

interface ResolvedSite {
  template: { key: string };
  capabilities: unknown[];
  media: unknown[];
  seoRecords: unknown[];
  monetization: { placements: unknown[]; affiliate: unknown };
}

async function main() {
  const { base, close } = await startIntegrationApp();
  try {
    if (!AppDataSource.isInitialized) await AppDataSource.initialize();
    await AppDataSource.query('DELETE FROM workspace_quota_counters');
    const ownerA = await bootstrapOwner(base);
    const token = ownerA.authz.authorization.replace('Bearer ', '');
    const suffix = randomUUID().slice(0, 8);
    const planA = await req(base, '/api/v1/tenant/subscription', {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ planKey: 'growth' }),
    });
    assert.equal(planA.status, 201);

    const createdB = await req(base, '/api/v1/tenant/workspaces', {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ name: `P1 Other ${suffix}`, slug: `p1-other-${suffix}`, type: 'internal' }),
    });
    assert.equal(createdB.status, 201);
    const workspaceB = (createdB.body as { workspace: { id: string } }).workspace.id;
    const authzB = await switchWorkspace(base, token, workspaceB);
    const planB = await req(base, '/api/v1/tenant/subscription', {
      method: 'POST',
      headers: authzB,
      body: JSON.stringify({ planKey: 'growth' }),
    });
    assert.equal(planB.status, 201);

    const portfolio = await req(base, '/api/v1/portfolios', {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ name: `P1 Portfolio ${suffix}`, slug: `p1-portfolio-${suffix}` }),
    });
    assert.equal(portfolio.status, 201);
    const portfolioId = (portfolio.body as { id: string }).id;

    const opportunity = await req(base, '/api/v1/opportunities', {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ title: `P1 Opportunity ${suffix}`, slug: `p1-opp-${suffix}`, market: 'US', language: 'en' }),
    });
    assert.equal(opportunity.status, 201);
    const opportunityId = (opportunity.body as { id: string }).id;
    const score = await req(base, `/api/v1/opportunities/${opportunityId}/score`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ demandScore: 80, monetizationScore: 70, competitionScore: 60, intentScore: 75, executionScore: 85, fitScore: 90, confidenceScore: 80, overrideReason: 'P1 spec calibrated confidence' }),
    });
    assert.equal(score.status, 201);
    const evidence = await req(base, `/api/v1/opportunities/${opportunityId}/evidence`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ evidenceType: 'search_demand', claim: 'Verified demand', sourceName: 'p1-spec', verificationStatus: 'verified', observedAt: new Date().toISOString() }),
    });
    assert.equal(evidence.status, 201);
    const review = await req(base, `/api/v1/opportunities/${opportunityId}/reviews`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ decision: 'approved', rationale: 'Verified demand' }),
    });
    assert.equal(review.status, 201);
    const proposal = await req(base, `/api/v1/opportunities/${opportunityId}/launch-proposal`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ portfolioId, name: `P1 Site ${suffix}`, slug: `p1-site-prop-${suffix}`, plan: { channel: 'seo' } }),
    });
    assert.equal(proposal.status, 201);
    const proposalId = (proposal.body as { proposal: { id: string } }).proposal.id;
    const proposalApprove = await req(base, `/api/v1/opportunities/${opportunityId}/launch-proposals/${proposalId}/approve`, {
      method: 'POST',
      headers: ownerA.authz,
    });
    assert.equal(proposalApprove.status, 201);
    const launched = await req(base, `/api/v1/opportunities/${opportunityId}/launch`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ portfolioId, name: `P1 Site ${suffix}`, slug: `p1-site-${suffix}`, proposalId }),
    });
    assert.equal(launched.status, 201);
    const assetId = (launched.body as { asset: { id: string } }).asset.id;

    const template = await req(base, '/api/v1/asset-templates', {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({
        key: `blog-standard-${suffix}`,
        name: 'Blog Standard',
        assetType: 'blog',
        description: 'Config-driven blog',
        capabilities: ['seo', 'media'],
        blockSchemas: [{ type: 'hero', fields: ['title'] }],
        isDefault: true,
      }),
    });
    assert.equal(template.status, 201);
    const templateId = (template.body as { id: string }).id;
    const capabilities = await req(base, `/api/v1/asset-templates/${templateId}/capabilities`, { headers: ownerA.authz });
    assert.equal(capabilities.status, 200);
    assert.equal((capabilities.body as Array<{ key: string }>).length, 2);
    const toggled = await req(base, `/api/v1/asset-templates/${templateId}/capabilities`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ capabilities: [{ key: 'media', enabled: false, config: { maxBytes: 1024 } }] }),
    });
    assert.equal(toggled.status, 201);
    assert.equal((toggled.body as Array<{ key: string; enabled: boolean }>).find((item) => item.key === 'media')?.enabled, false);

    const badTemplate = await req(base, '/api/v1/asset-templates', {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ key: `magazine-${suffix}`, name: 'Magazine', assetType: 'magazine', capabilities: ['seo'] }),
    });
    assert.equal(badTemplate.status, 201);
    const wrongType = await req(base, `/api/v1/assets/${assetId}/template`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ templateId: (badTemplate.body as { id: string }).id }),
    });
    assert.equal(wrongType.status, 400);
    const applied = await req(base, `/api/v1/assets/${assetId}/template`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ templateId }),
    });
    assert.equal(applied.status, 201);
    assert.equal((applied.body as { asset: { templateId: string } }).asset.templateId, templateId);

    const theme = await req(base, '/api/v1/asset-themes', {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ key: `p1-theme-${suffix}`, name: 'P1 Theme', assetType: 'blog', tokens: { brand: '#111' } }),
    });
    assert.equal(theme.status, 201);
    const themeId = (theme.body as { id: string }).id;

    const cfgPayload = JSON.stringify({ themeId, siteConfig: { locale: 'en' }, seoConfig: { title: `P1 Title ${suffix}` }, contentPlan: { sections: ['home'] }, config: { hero: 'P1 Hero v1' } });
    const idemKey = `p1-cfg-${randomUUID()}`;
    const cfg1 = await req(base, `/api/v1/assets/${assetId}/config-versions`, {
      method: 'POST',
      headers: { ...ownerA.authz, 'Idempotency-Key': idemKey },
      body: cfgPayload,
    });
    assert.equal(cfg1.status, 201);
    const cfg1Replay = await req(base, `/api/v1/assets/${assetId}/config-versions`, {
      method: 'POST',
      headers: { ...ownerA.authz, 'Idempotency-Key': idemKey },
      body: cfgPayload,
    });
    assert.equal(cfg1Replay.status, 201);
    assert.equal(cfg1Replay.headers.get('x-idempotent-replay'), 'true');
    assert.deepEqual(cfg1Replay.body, cfg1.body);
    assert.equal((cfg1.body as { config: { version: number } }).config.version, 1);

    const page = await req(base, `/api/v1/assets/${assetId}/pages`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ slug: 'home', title: 'Home', pageType: 'home', status: 'published', content: { blocks: [{ type: 'hero', title: 'P1' }] }, sortOrder: 0 }),
    });
    assert.equal(page.status, 201);
    const pageId = (page.body as { id: string }).id;
    const contentItem = await req(base, `/api/v1/assets/${assetId}/content-items`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ key: 'intro', title: 'Intro', body: 'Welcome', pageId, status: 'published' }),
    });
    assert.equal(contentItem.status, 201);

    const badMedia = await req(base, `/api/v1/assets/${assetId}/media`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ key: 'hero', provider: 'signed-url', mimeType: 'application/x-sh', byteSize: 10 }),
    });
    assert.equal(badMedia.status, 400);
    const media = await req(base, `/api/v1/assets/${assetId}/media`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ key: 'hero', provider: 'signed-url', mimeType: 'image/png', byteSize: 1024, width: 800, height: 600 }),
    });
    assert.equal(media.status, 201);
    const mediaBody = media.body as { media: { id: string; status: string }; uploadUrl: string };
    assert.ok(mediaBody.uploadUrl.startsWith('https://uploads.adverse.local/'));
    assert.equal(mediaBody.media.status, 'pending');
    const mediaReady = await req(base, `/api/v1/assets/${assetId}/media/${mediaBody.media.id}/ready`, { method: 'POST', headers: ownerA.authz });
    assert.equal(mediaReady.status, 201);
    assert.equal((mediaReady.body as { status: string }).status, 'ready');

    const seo1 = await req(base, `/api/v1/assets/${assetId}/seo`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ pageId, title: `Home SEO ${suffix}`, description: 'P1 home', structuredData: { '@type': 'WebSite' } }),
    });
    assert.equal(seo1.status, 201);
    assert.equal((seo1.body as { version: number }).version, 1);
    const seo2 = await req(base, `/api/v1/assets/${assetId}/seo`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ pageId, title: `Home SEO v2 ${suffix}` }),
    });
    assert.equal(seo2.status, 201);
    assert.equal((seo2.body as { version: number }).version, 2);

    const domain = await req(base, `/api/v1/assets/${assetId}/domains`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ hostname: `p1-${suffix}.example.com`, domainType: 'primary', isPrimary: true }),
    });
    assert.equal(domain.status, 201);
    const domainId = (domain.body as { id: string }).id;
    const hostname = (domain.body as { hostname: string }).hostname;

    const failedChecks = await req(base, `/api/v1/assets/${assetId}/quality-checks/run`, { method: 'POST', headers: ownerA.authz });
    assert.equal(failedChecks.status, 201);
    assert.equal((failedChecks.body as { passed: boolean }).passed, false);
    assert.ok((failedChecks.body as { checks: Array<{ checkKey: string; status: string }> }).checks.some((check) => check.checkKey === 'builtin:primary_domain' && check.status === 'fail'));
    const publishBlocked = await req(base, `/api/v1/assets/${assetId}/publish`, { method: 'POST', headers: ownerA.authz, body: JSON.stringify({ label: 'v1' }) });
    assert.equal(publishBlocked.status, 400);
    assert.equal((await req(base, `/api/v1/domains/${domainId}/verify`, { method: 'POST', headers: ownerA.authz })).status, 201);

    const manualFail = await req(base, `/api/v1/assets/${assetId}/quality-checks`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ checkKey: 'editorial', category: 'review', status: 'fail', severity: 'blocking', message: 'Needs review' }),
    });
    assert.equal(manualFail.status, 201);
    assert.equal((manualFail.body as { passed: boolean }).passed, false);
    assert.equal((await req(base, `/api/v1/assets/${assetId}/publish`, { method: 'POST', headers: ownerA.authz, body: JSON.stringify({}) })).status, 400);
    const manualPass = await req(base, `/api/v1/assets/${assetId}/quality-checks`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ checkKey: 'editorial', category: 'review', status: 'pass', severity: 'blocking', message: 'Reviewed' }),
    });
    assert.equal(manualPass.status, 201);
    assert.equal((manualPass.body as { passed: boolean }).passed, true);

    const ready = await req(base, `/api/v1/assets/${assetId}/ready`, { method: 'POST', headers: ownerA.authz });
    assert.equal(ready.status, 201);
    assert.equal((ready.body as { asset: { factoryStatus: string } }).asset.factoryStatus, 'ready_to_publish');

    const published1 = await req(base, `/api/v1/assets/${assetId}/publish`, { method: 'POST', headers: ownerA.authz, body: JSON.stringify({ label: 'v1' }) });
    assert.equal(published1.status, 201);
    const pub1Id = (published1.body as { id: string }).id;
    const pubs = await req(base, `/api/v1/assets/${assetId}/publications`, { headers: ownerA.authz });
    assert.equal(pubs.status, 200);
    const snapshot = ((pubs.body as Array<{ id: string; snapshot: unknown }>).find((item) => item.id === pub1Id))?.snapshot as FactorySnapshot;
    assert.equal(snapshot.template.key, `blog-standard-${suffix}`);
    assert.ok(Array.isArray(snapshot.capabilities));
    assert.ok(Array.isArray(snapshot.media));
    assert.ok(Array.isArray(snapshot.contentItems));
    assert.ok(Array.isArray(snapshot.seoRecords));
    assert.ok(Array.isArray(snapshot.qualityChecks));
    assert.equal(snapshot.domain.hostname, hostname);

    const builds = await req(base, `/api/v1/assets/${assetId}/builds`, { headers: ownerA.authz });
    assert.equal(builds.status, 200);
    assert.equal((builds.body as Array<{ version: number }>).length, 1);
    const deployments = await req(base, `/api/v1/assets/${assetId}/deployments`, { headers: ownerA.authz });
    assert.equal(deployments.status, 200);
    const deploymentId = (deployments.body as Array<{ id: string; healthStatus: string }>)[0].id;
    assert.equal((deployments.body as Array<{ healthStatus: string }>)[0].healthStatus, 'healthy');
    const health = await req(base, `/api/v1/assets/${assetId}/deployments/${deploymentId}/health`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ healthStatus: 'degraded' }),
    });
    assert.equal(health.status, 201);
    assert.equal((health.body as { healthStatus: string }).healthStatus, 'degraded');

    const resolved = await req(base, `/api/v1/public/site/resolve?host=${encodeURIComponent(hostname)}`);
    assert.equal(resolved.status, 200);
    const resolvedBody = resolved.body as ResolvedSite;
    assert.equal(resolvedBody.template.key, `blog-standard-${suffix}`);
    assert.ok(Array.isArray(resolvedBody.capabilities));
    assert.equal(resolvedBody.media.length, 1);
    assert.equal(resolvedBody.seoRecords.length, 2);
    assert.ok(resolvedBody.monetization?.placements);
    assert.ok(resolvedBody.monetization?.affiliate);

    const cfg2 = await req(base, `/api/v1/assets/${assetId}/config-versions`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ config: { hero: 'P1 Hero v2' } }),
    });
    assert.equal(cfg2.status, 201);
    const published2 = await req(base, `/api/v1/assets/${assetId}/publish`, { method: 'POST', headers: ownerA.authz, body: JSON.stringify({ label: 'v2' }) });
    assert.equal(published2.status, 201);
    const rollback = await req(base, `/api/v1/assets/${assetId}/rollback`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ publicationId: pub1Id }),
    });
    assert.equal(rollback.status, 201);
    assert.equal((rollback.body as { isActive: boolean }).isActive, true);

    const paused = await req(base, `/api/v1/assets/${assetId}/pause`, { method: 'POST', headers: ownerA.authz });
    assert.equal(paused.status, 201);
    assert.equal((paused.body as { factoryStatus: string }).factoryStatus, 'paused');
    assert.equal((await req(base, `/api/v1/public/site/resolve?host=${encodeURIComponent(hostname)}`)).status, 404);
    const resumed = await req(base, `/api/v1/assets/${assetId}/resume`, { method: 'POST', headers: ownerA.authz });
    assert.equal(resumed.status, 201);
    assert.equal((await req(base, `/api/v1/public/site/resolve?host=${encodeURIComponent(hostname)}`)).status, 200);

    const crossDenials: Array<[string, RequestInit]> = [
      [`/api/v1/asset-templates/${templateId}/capabilities`, { headers: authzB }],
      [`/api/v1/assets/${assetId}/template`, { method: 'POST', headers: authzB, body: JSON.stringify({ templateId }) }],
      [`/api/v1/assets/${assetId}/factory`, { headers: authzB }],
      [`/api/v1/assets/${assetId}/config-versions`, { method: 'POST', headers: authzB, body: JSON.stringify({ config: { hero: 'nope' } }) }],
      [`/api/v1/assets/${assetId}/pages`, { headers: authzB }],
      [`/api/v1/assets/${assetId}/pages`, { method: 'POST', headers: authzB, body: JSON.stringify({ slug: 'x', title: 'X' }) }],
      [`/api/v1/assets/${assetId}/content-items`, { headers: authzB }],
      [`/api/v1/assets/${assetId}/content-items`, { method: 'POST', headers: authzB, body: JSON.stringify({ key: 'x', title: 'X', body: '' }) }],
      [`/api/v1/assets/${assetId}/media`, { headers: authzB }],
      [`/api/v1/assets/${assetId}/media`, { method: 'POST', headers: authzB, body: JSON.stringify({ key: 'x', provider: 'object', mimeType: 'image/png', byteSize: 1 }) }],
      [`/api/v1/assets/${assetId}/seo`, { headers: authzB }],
      [`/api/v1/assets/${assetId}/seo`, { method: 'POST', headers: authzB, body: JSON.stringify({ pageId, title: 'X' }) }],
      [`/api/v1/assets/${assetId}/quality-checks`, { headers: authzB }],
      [`/api/v1/assets/${assetId}/quality-checks/run`, { method: 'POST', headers: authzB }],
      [`/api/v1/assets/${assetId}/ready`, { method: 'POST', headers: authzB }],
      [`/api/v1/assets/${assetId}/publish`, { method: 'POST', headers: authzB, body: JSON.stringify({}) }],
      [`/api/v1/assets/${assetId}/pause`, { method: 'POST', headers: authzB }],
      [`/api/v1/assets/${assetId}/rollback`, { method: 'POST', headers: authzB, body: JSON.stringify({ publicationId: pub1Id }) }],
      [`/api/v1/assets/${assetId}/publications`, { headers: authzB }],
      [`/api/v1/assets/${assetId}/builds`, { headers: authzB }],
      [`/api/v1/assets/${assetId}/deployments`, { headers: authzB }],
    ];
    for (const [path, init] of crossDenials) {
      const denied = await req(base, path, init);
      assert.equal(denied.status, 404, `${init.method ?? 'GET'} ${path} returned ${denied.status}`);
    }
    const templatesB = await req(base, '/api/v1/asset-templates', { headers: authzB });
    assert.equal(templatesB.status, 200);
    assert.equal((templatesB.body as Array<{ id: string }>).some((row) => row.id === templateId), false);

    const portfolioB = await req(base, '/api/v1/portfolios', {
      method: 'POST',
      headers: authzB,
      body: JSON.stringify({ name: `P1 B Portfolio ${suffix}`, slug: `p1-b-portfolio-${suffix}` }),
    });
    assert.equal(portfolioB.status, 201);
    const assetB = await req(base, '/api/v1/assets', {
      method: 'POST',
      headers: authzB,
      body: JSON.stringify({ portfolioId: (portfolioB.body as { id: string }).id, name: 'P1 B Asset', slug: `p1-b-asset-${suffix}`, type: 'blog' }),
    });
    assert.equal(assetB.status, 201);
    const domainB = await req(base, `/api/v1/assets/${(assetB.body as { id: string }).id}/domains`, {
      method: 'POST',
      headers: authzB,
      body: JSON.stringify({ hostname: `p1-b-${suffix}.example.com`, domainType: 'primary', isPrimary: true }),
    });
    assert.equal(domainB.status, 201);
    assert.equal((await req(base, `/api/v1/domains/${(domainB.body as { id: string }).id}/verify`, { method: 'POST', headers: authzB })).status, 201);
    assert.equal((await req(base, `/api/v1/public/site/resolve?host=${encodeURIComponent((domainB.body as { hostname: string }).hostname)}`)).status, 404);

    const archived = await req(base, `/api/v1/assets/${assetId}/archive`, { method: 'POST', headers: ownerA.authz });
    assert.equal(archived.status, 201);
    assert.equal((archived.body as { factoryStatus: string }).factoryStatus, 'archived');
    assert.equal((await req(base, `/api/v1/public/site/resolve?host=${encodeURIComponent(hostname)}`)).status, 404);
    assert.equal((await req(base, `/api/v1/assets/${assetId}/quality-checks/run`, { method: 'POST', headers: ownerA.authz })).status, 400);

    console.log('asset factory phase 1 suite: OK');
  } finally {
    await close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
