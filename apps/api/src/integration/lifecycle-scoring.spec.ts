import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { AppDataSource, AuditLog, claimBusinessIdempotencyKey, seedWorkspaceRoles, withWorkspaceContext, queueForEvent } from '@adverse/database';
import { handleEvaluateOpportunity } from '../../../worker/src/intelligence/jobs';
import { hashPassword } from '../common/auth/password';
import { bootstrapOwner, req, startIntegrationApp, switchWorkspace } from './harness';

const SCORE_DIMS = { demandScore: 80, monetizationScore: 70, competitionScore: 60, intentScore: 75, executionScore: 85, fitScore: 90 };

interface ConfigRow {
  id: string;
  version: string;
  isActive: boolean;
  staleTotalPenaltyPoints: string;
  staleAfterDays: number;
}

async function addWorkspaceMemberWithRole(workspaceId: string, roleKey: string, label: string, base: string) {
  const ds = AppDataSource;
  const suffix = randomUUID().slice(0, 8);
  const userId = randomUUID();
  const email = `${label}-${suffix}@example.com`;
  const password = 'ChangeMe123!';
  await ds.query(`INSERT INTO users (id,email,full_name,status,email_verified_at) VALUES ($1,$2,$3,'active',now())`, [userId, email, `${label} user`]);
  await ds.query(`INSERT INTO auth_identities (user_id,provider,provider_subject,password_hash) VALUES ($1,'password',$2,$3)`, [userId, email, hashPassword(password)]);
  const roles = (await ds.query(`SELECT id FROM workspace_roles WHERE workspace_id=$1 AND key=$2 LIMIT 1`, [workspaceId, roleKey])) as Array<{ id: string }>;
  assert.ok(roles[0], `role ${roleKey} must exist`);
  await ds.query(`INSERT INTO workspace_members (workspace_id,user_id,role_id,status) VALUES ($1,$2,$3,'active')`, [workspaceId, userId, roles[0].id]);
  const login = await req(base, '/api/v1/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  assert.equal(login.status, 201);
  const token = (login.body as { accessToken: string }).accessToken;
  const authz = await switchWorkspace(base, token, workspaceId);
  return { userId, authz };
}

async function createOpportunity(base: string, authz: Record<string, string>, label: string): Promise<string> {
  const res = await req(base, '/api/v1/opportunities', {
    method: 'POST',
    headers: authz,
    body: JSON.stringify({ title: `${label} ${randomUUID().slice(0, 8)}`, slug: `${label}-${randomUUID().slice(0, 8)}`, market: 'US', language: 'en' }),
  });
  assert.equal(res.status, 201);
  return (res.body as { id: string }).id;
}

async function getOpportunityStatus(base: string, authz: Record<string, string>, id: string): Promise<string> {
  const res = await req(base, `/api/v1/opportunities/${id}`, { headers: authz });
  assert.equal(res.status, 200);
  return (res.body as { status: string }).status;
}

async function main() {
  const { base, close } = await startIntegrationApp();
  try {
    if (!AppDataSource.isInitialized) await AppDataSource.initialize();
    const ds = AppDataSource;
    await ds.query('DELETE FROM workspace_quota_counters');
    const ownerA = await bootstrapOwner(base);
    const suffix = randomUUID().slice(0, 8);
    const wsA = ownerA.workspaceId;
    const planA = await req(base, '/api/v1/tenant/subscription', { method: 'POST', headers: ownerA.authz, body: JSON.stringify({ planKey: 'growth' }) });
    assert.equal(planA.status, 201);

    const createdB = await req(base, '/api/v1/tenant/workspaces', {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ name: `Lifecycle B ${suffix}`, slug: `lifecycle-b-${suffix}`, type: 'internal' }),
    });
    assert.equal(createdB.status, 201);
    const workspaceB = (createdB.body as { workspace: { id: string } }).workspace.id;
    const tokenA = ownerA.authz.authorization.replace('Bearer ', '');
    const authzB = await switchWorkspace(base, tokenA, workspaceB);
    const planB = await req(base, '/api/v1/tenant/subscription', { method: 'POST', headers: authzB, body: JSON.stringify({ planKey: 'growth' }) });
    assert.equal(planB.status, 201);

    await ds.transaction(async (m) => {
      await m.query(`SELECT set_config('app.workspace_id',$1,true)`, [wsA]);
      await seedWorkspaceRoles(m, wsA);
    });

    const ownerUserRow = (await ds.query(`SELECT id FROM users WHERE email='admin@adverse.local' LIMIT 1`)) as Array<{ id: string }>;
    const ownerUserId = ownerUserRow[0].id;
    const analyst = await addWorkspaceMemberWithRole(wsA, 'analyst', `analyst-${suffix}`, base);
    const operator = await addWorkspaceMemberWithRole(wsA, 'operator', `operator-${suffix}`, base);

    const mkPortfolio = async (authz: Record<string, string>, label: string) => {
      const res = await req(base, '/api/v1/portfolios', { method: 'POST', headers: authz, body: JSON.stringify({ name: `${label} ${suffix}`, slug: `${label}-${suffix}` }) });
      assert.equal(res.status, 201);
      return (res.body as { id: string }).id;
    };
    const portfolioA = await mkPortfolio(ownerA.authz, 'lc-port-a');
    const portfolioA2 = await mkPortfolio(ownerA.authz, 'lc-port-a2');
    const portfolioB = await mkPortfolio(authzB, 'lc-port-b');

    // 1. Versioned scoring config lifecycle & permissions
    assert.equal((await req(base, '/api/v1/opportunity-scoring-configs', { headers: ownerA.authz })).status, 200);
    assert.equal((await req(base, '/api/v1/opportunity-scoring-configs', { headers: analyst.authz })).status, 403);
    assert.equal((await req(base, '/api/v1/opportunity-scoring-configs', {
      method: 'POST', headers: analyst.authz, body: JSON.stringify({ version: '2.0.0' }),
    })).status, 403);

    const badWeights = await req(base, '/api/v1/opportunity-scoring-configs', {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ version: 'bad-w', weights: { demand: 0.9 } }),
    });
    assert.equal(badWeights.status, 400);

    const cfg2 = await req(base, '/api/v1/opportunity-scoring-configs', {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({
        version: '2.0.0',
        weights: { demand: 0.5, monetization: 0.1, competition: 0.1, intent: 0.1, execution: 0.1, fit: 0.1 },
        staleTotalPenaltyPoints: 12,
        staleAfterDays: 30,
      }),
    });
    if (cfg2.status !== 201) console.error('CFG2_FAIL', cfg2.body);
    assert.equal(cfg2.status, 201);
    const cfg2Body = cfg2.body as ConfigRow;
    assert.equal(cfg2Body.isActive, true);
    assert.equal(cfg2Body.staleAfterDays, 30);

    const dupCfg = await req(base, '/api/v1/opportunity-scoring-configs', {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ version: '2.0.0' }),
    });
    assert.equal(dupCfg.status, 409);

    const cfg21 = await req(base, '/api/v1/opportunity-scoring-configs', {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({
        version: '2.1.0',
        weights: { demand: 0.1, monetization: 0.2, competition: 0.1, intent: 0.2, execution: 0.2, fit: 0.2 },
        staleTotalPenaltyPoints: 5,
        staleAfterDays: 45,
      }),
    });
    assert.equal(cfg21.status, 201);
    const cfg21Body = cfg21.body as ConfigRow;
    const listAfter21 = (await req(base, '/api/v1/opportunity-scoring-configs', { headers: ownerA.authz })).body as ConfigRow[];
    assert.equal(listAfter21.find((c) => c.version === '2.0.0')?.isActive, false);
    assert.equal(listAfter21.find((c) => c.version === '2.1.0')?.isActive, true);

    const draftCfg = await req(base, '/api/v1/opportunity-scoring-configs', {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ version: '3.0.0', isActive: false, weights: { demand: 1, monetization: 0, competition: 0, intent: 0, execution: 0, fit: 0 } }),
    });
    assert.equal(draftCfg.status, 201);
    assert.equal((draftCfg.body as ConfigRow).isActive, false);
    const listAfterDraft = (await req(base, '/api/v1/opportunity-scoring-configs', { headers: ownerA.authz })).body as ConfigRow[];
    assert.equal(listAfterDraft.find((c) => c.version === '2.1.0')?.isActive, true);

    // 2. Version pinning, inactive pin, stale window, and audited override
    const oppScore = await createOpportunity(base, ownerA.authz, 'score-opp');
    const pinnedDraft = await req(base, `/api/v1/opportunities/${oppScore}/score`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ ...SCORE_DIMS, scoringVersion: '3.0.0' }),
    });
    assert.equal(pinnedDraft.status, 201);
    const pinnedDraftBody = pinnedDraft.body as { scoringVersion: string; totalScore: string; factors: Record<string, unknown> };
    assert.equal(pinnedDraftBody.scoringVersion, '3.0.0');
    assert.equal(Number(pinnedDraftBody.factors.weightedBase), 80);
    assert.equal(Number(pinnedDraftBody.factors.staleTotalPenalty), 5);
    assert.equal(Number(pinnedDraftBody.totalScore), 75);
    assert.equal(await getOpportunityStatus(base, ownerA.authz, oppScore), 'evaluated');

    const activeScore = await req(base, `/api/v1/opportunities/${oppScore}/score`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify(SCORE_DIMS),
    });
    assert.equal(activeScore.status, 201);
    const activeScoreBody = activeScore.body as { scoringVersion: string; totalScore: string; factors: Record<string, unknown> };
    assert.equal(activeScoreBody.scoringVersion, '2.1.0');
    const expected21 = 0.1 * 80 + 0.2 * 70 + 0.1 * 60 + 0.2 * 75 + 0.2 * 85 + 0.2 * 90;
    assert.equal(Number(activeScoreBody.factors.weightedBase), expected21);
    assert.equal(Number(activeScoreBody.totalScore), expected21 - 5);

    assert.equal((await req(base, `/api/v1/opportunities/${oppScore}/score`, {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ ...SCORE_DIMS, scoringVersion: '9.9.9' }),
    })).status, 400);

    const activate2 = await req(base, `/api/v1/opportunity-scoring-configs/${cfg2Body.id}/activate`, { method: 'POST', headers: ownerA.authz });
    assert.equal(activate2.status, 201);
    assert.equal((activate2.body as { isActive: boolean }).isActive, true);

    // Stale evidence 35 days old: stale under 30d config 2.0.0, fresh under 45d config 2.1.0
    const oppStale = await createOpportunity(base, ownerA.authz, 'stale-opp');
    const oldObserved = new Date(Date.now() - 35 * 24 * 60 * 60 * 1000).toISOString();
    const futureExpiry = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
    const evStale = await req(base, `/api/v1/opportunities/${oppStale}/evidence`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ evidenceType: 'search_demand', claim: '35 day old verified demand', verificationStatus: 'verified', observedAt: oldObserved, expiresAt: futureExpiry }),
    });
    assert.equal(evStale.status, 201);

    const staleBy30 = await req(base, `/api/v1/opportunities/${oppStale}/score`, {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify(SCORE_DIMS),
    });
    assert.equal(staleBy30.status, 201);
    const staleBy30Body = staleBy30.body as { scoringVersion: string; totalScore: string; factors: Record<string, unknown> };
    assert.equal(staleBy30Body.scoringVersion, '2.0.0');
    assert.equal(staleBy30Body.factors.stale, true);
    assert.equal(staleBy30Body.factors.staleAfterDays, 30);
    assert.equal(staleBy30Body.factors.staleTotalPenalty, 12);
    assert.equal(Number(staleBy30Body.totalScore), Number(staleBy30Body.factors.weightedBase) - 12);

    const freshBy45 = await req(base, `/api/v1/opportunities/${oppStale}/score`, {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ ...SCORE_DIMS, scoringVersion: '2.1.0' }),
    });
    assert.equal(freshBy45.status, 201);
    const freshBy45Body = freshBy45.body as { totalScore: string; factors: Record<string, unknown> };
    assert.equal(freshBy45Body.factors.stale, false);
    assert.equal(freshBy45Body.factors.staleTotalPenalty, 0);
    assert.equal(Number(freshBy45Body.totalScore), Number(freshBy45Body.factors.weightedBase));

    // Manual confidence override requires reason and writes audit log with actorId
    assert.equal((await req(base, `/api/v1/opportunities/${oppStale}/score`, {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ ...SCORE_DIMS, confidenceScore: 92 }),
    })).status, 400);
    assert.equal((await req(base, `/api/v1/opportunities/${oppStale}/score`, {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ ...SCORE_DIMS, confidenceScore: 92, overrideReason: 'ab' }),
    })).status, 400);

    const overrideScore = await req(base, `/api/v1/opportunities/${oppStale}/score`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ ...SCORE_DIMS, confidenceScore: 92, overrideReason: 'Domain expert adjustment after call' }),
    });
    assert.equal(overrideScore.status, 201);
    const overrideBody = overrideScore.body as { confidenceScore: string; createdBy: string; factors: Record<string, unknown> };
    assert.equal(overrideBody.confidenceScore, '92.00');
    assert.equal(overrideBody.createdBy, ownerUserId);
    assert.equal(overrideBody.factors.confidenceSource, 'manual');
    assert.equal(overrideBody.factors.overrideReason, 'Domain expert adjustment after call');

    const overrideAudits = await withWorkspaceContext(ds, { workspaceId: wsA }, (m) => m.getRepository(AuditLog).find({
      where: { workspaceId: wsA, resourceId: oppStale },
    }));
    const overrideAudit = overrideAudits.find((a) => a.action === 'opportunity.score_overridden');
    assert.ok(overrideAudit, 'score_overridden audit must exist');
    assert.equal(overrideAudit.actorId, ownerUserId);
    assert.equal(overrideAudit.metadata.reason, 'Domain expert adjustment after call');
    const scoredAudits = overrideAudits.filter((a) => a.action === 'opportunity.scored');
    assert.ok(scoredAudits.length >= 3);
    assert.ok(scoredAudits.every((a) => a.actorId === ownerUserId));

    // 3. Worker scoring version resolution, dedupe, and stale total penalty
    const oppWorker = await createOpportunity(base, ownerA.authz, 'worker-opp');
    const evFreshWorker = await req(base, `/api/v1/opportunities/${oppWorker}/evidence`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ evidenceType: 'search_demand', claim: 'Fresh worker evidence', verificationStatus: 'verified', observedAt: new Date().toISOString() }),
    });
    assert.equal(evFreshWorker.status, 201);
    const evExpiredId = (evFreshWorker.body as { id: string }).id;
    await withWorkspaceContext(ds, { workspaceId: wsA }, (m) => m.query(`UPDATE opportunity_evidence SET observed_at = now() - interval '10 days', expires_at = now() - interval '1 day' WHERE id = $1`, [evExpiredId]));
    await req(base, `/api/v1/opportunities/${oppWorker}/evidence`, {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ evidenceType: 'search_demand', claim: 'Non-expired worker evidence', verificationStatus: 'estimated', observedAt: new Date().toISOString(), expiresAt: futureExpiry }),
    });

    const wkRes = await handleEvaluateOpportunity({ workspaceId: wsA, opportunityId: oppWorker, scoringVersion: '2.0.0', idempotencyKey: `wk-${suffix}-1` });
    assert.equal(wkRes.scoringVersion, '2.0.0');
    assert.equal(wkRes.deduped, false);
    const wkDedup = await handleEvaluateOpportunity({ workspaceId: wsA, opportunityId: oppWorker, scoringVersion: '2.0.0', idempotencyKey: `wk-${suffix}-1` });
    assert.equal(wkDedup.deduped, true);
    assert.equal(wkDedup.scoreId, wkRes.scoreId);
    await assert.rejects(
      () => handleEvaluateOpportunity({ workspaceId: wsA, opportunityId: oppWorker, scoringVersion: 'missing-version' }),
      /Scoring config version not found/,
    );

    // Score preserves higher lifecycle status (API and worker)
    const approveWorkerOpp = await req(base, `/api/v1/opportunities/${oppWorker}/reviews`, {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ decision: 'approved', rationale: 'Approved for scoring preservation test' }),
    });
    assert.equal(approveWorkerOpp.status, 201);
    assert.equal(await getOpportunityStatus(base, ownerA.authz, oppWorker), 'approved');
    const rescoreApproved = await req(base, `/api/v1/opportunities/${oppWorker}/score`, {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify(SCORE_DIMS),
    });
    assert.equal(rescoreApproved.status, 201);
    assert.equal(await getOpportunityStatus(base, ownerA.authz, oppWorker), 'approved');
    await handleEvaluateOpportunity({ workspaceId: wsA, opportunityId: oppWorker, scoringVersion: '2.0.0', idempotencyKey: `wk-${suffix}-2` });
    assert.equal(await getOpportunityStatus(base, ownerA.authz, oppWorker), 'approved');

    // 4. Strict status machine
    const oppMachine = await createOpportunity(base, ownerA.authz, 'machine-opp');
    const transition = (status: string) => req(base, `/api/v1/opportunities/${oppMachine}/transition`, {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ status }),
    });
    assert.equal((await transition('discovered')).status, 400);
    assert.equal((await transition('approved')).status, 400);
    assert.equal((await transition('launched')).status, 400);
    assert.equal((await transition('launch_proposed')).status, 400);
    assert.equal((await transition('under_review')).status, 400);
    assert.equal((await transition('evaluated')).status, 201);
    assert.equal((await transition('under_review')).status, 201);
    assert.equal((await transition('approved')).status, 400);
    const rejReview = await req(base, `/api/v1/opportunities/${oppMachine}/reviews`, {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ decision: 'rejected', rationale: 'Reject to test terminal rules' }),
    });
    assert.equal(rejReview.status, 201);
    assert.equal(await getOpportunityStatus(base, ownerA.authz, oppMachine), 'rejected');
    assert.equal((await req(base, `/api/v1/opportunities/${oppMachine}/score`, { method: 'POST', headers: ownerA.authz, body: JSON.stringify(SCORE_DIMS) })).status, 400);
    assert.equal((await transition('enriched')).status, 201);
    assert.equal((await transition('archived')).status, 201);
    assert.equal((await transition('discovered')).status, 400);
    assert.equal(await getOpportunityStatus(base, ownerA.authz, oppMachine), 'archived');

    // 5. Launch gating, proposal approval/rejection, permissions, idempotency
    const oppLaunch = await createOpportunity(base, ownerA.authz, 'launch-opp');
    assert.equal((await req(base, `/api/v1/opportunities/${oppLaunch}/score`, { method: 'POST', headers: ownerA.authz, body: JSON.stringify(SCORE_DIMS) })).status, 201);
    const launchNoProposal = () => req(base, `/api/v1/opportunities/${oppLaunch}/launch`, {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ portfolioId: portfolioA, name: 'Launch Site', slug: `launch-site-${suffix}` }),
    });
    assert.equal((await launchNoProposal()).status, 400);
    assert.equal((await req(base, `/api/v1/opportunities/${oppLaunch}/reviews`, { method: 'POST', headers: ownerA.authz, body: JSON.stringify({ decision: 'approved', rationale: 'Approved review' }) })).status, 201);
    assert.equal((await launchNoProposal()).status, 400);

    assert.equal((await req(base, `/api/v1/opportunities/${oppLaunch}/launch-proposal`, {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ portfolioId: portfolioB, name: 'Cross Workspace Prop', slug: `cross-prop-${suffix}` }),
    })).status, 400);

    const prop1Res = await req(base, `/api/v1/opportunities/${oppLaunch}/launch-proposal`, {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ portfolioId: portfolioA, name: 'Launch Site Prop', slug: `launch-site-prop-${suffix}`, plan: { channel: 'seo' } }),
    });
    assert.equal(prop1Res.status, 201);
    const proposal1Id = (prop1Res.body as { proposal: { id: string } }).proposal.id;
    assert.equal(await getOpportunityStatus(base, ownerA.authz, oppLaunch), 'launch_proposed');

    const prop2Res = await req(base, `/api/v1/opportunities/${oppLaunch}/launch-proposal`, {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ portfolioId: portfolioA, name: 'Rejected Prop', slug: `rejected-prop-${suffix}` }),
    });
    assert.equal(prop2Res.status, 201);
    const proposal2Id = (prop2Res.body as { proposal: { id: string } }).proposal.id;

    assert.equal((await req(base, `/api/v1/opportunities/${oppLaunch}/launch`, {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ portfolioId: portfolioA, name: 'Unapproved', slug: `unapproved-${suffix}`, proposalId: proposal2Id }),
    })).status, 400);

    const rejectProp2 = await req(base, `/api/v1/opportunities/${oppLaunch}/launch-proposals/${proposal2Id}/reject`, { method: 'POST', headers: ownerA.authz });
    assert.equal(rejectProp2.status, 201);
    assert.equal((rejectProp2.body as { proposal: { status: string } }).proposal.status, 'rejected');
    assert.equal((await req(base, `/api/v1/opportunities/${oppLaunch}/launch-proposals/${proposal2Id}/approve`, { method: 'POST', headers: ownerA.authz })).status, 400);
    assert.equal((await req(base, `/api/v1/opportunities/${oppLaunch}/launch`, {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ portfolioId: portfolioA, name: 'Rejected', slug: `rejected-${suffix}`, proposalId: proposal2Id }),
    })).status, 400);

    const approveProp1 = await req(base, `/api/v1/opportunities/${oppLaunch}/launch-proposals/${proposal1Id}/approve`, { method: 'POST', headers: ownerA.authz });
    assert.equal(approveProp1.status, 201);
    const approvedProp1Body = approveProp1.body as { proposal: { status: string; approvedBy: string } };
    assert.equal(approvedProp1Body.proposal.status, 'approved');
    assert.equal(approvedProp1Body.proposal.approvedBy, ownerUserId);
    const reApproveProp1 = await req(base, `/api/v1/opportunities/${oppLaunch}/launch-proposals/${proposal1Id}/approve`, { method: 'POST', headers: ownerA.authz });
    assert.equal(reApproveProp1.status, 201);
    assert.equal((reApproveProp1.body as { deduped: boolean }).deduped, true);

    assert.equal((await req(base, `/api/v1/opportunities/${oppLaunch}/launch`, {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ portfolioId: portfolioA2, name: 'Wrong Portfolio', slug: `wrong-port-${suffix}`, proposalId: proposal1Id }),
    })).status, 400);
    assert.equal((await req(base, `/api/v1/opportunities/${oppLaunch}/launch`, {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ portfolioId: portfolioA, name: 'Missing Prop', slug: `missing-prop-${suffix}`, proposalId: randomUUID() }),
    })).status, 404);

    // Permission matrix (all against real workspace A resources)
    assert.equal((await req(base, '/api/v1/opportunities', { headers: analyst.authz })).status, 403);
    assert.equal((await req(base, `/api/v1/opportunities/${oppLaunch}/score`, { method: 'POST', headers: analyst.authz, body: JSON.stringify(SCORE_DIMS) })).status, 403);
    assert.equal((await req(base, `/api/v1/opportunities/${oppLaunch}/transition`, { method: 'POST', headers: analyst.authz, body: JSON.stringify({ status: 'archived' }) })).status, 403);
    assert.equal((await req(base, `/api/v1/opportunities/${oppLaunch}/launch-proposal`, {
      method: 'POST', headers: analyst.authz, body: JSON.stringify({ portfolioId: portfolioA, name: 'Analyst', slug: `analyst-prop-${suffix}` }),
    })).status, 403);
    assert.equal((await req(base, `/api/v1/opportunities/${oppLaunch}/launch-proposals/${proposal1Id}/approve`, { method: 'POST', headers: analyst.authz })).status, 403);
    const launchAttempt = (authz: Record<string, string>) => req(base, `/api/v1/opportunities/${oppLaunch}/launch`, {
      method: 'POST', headers: authz, body: JSON.stringify({ portfolioId: portfolioA, name: 'Perm Site', slug: `perm-site-${suffix}`, proposalId: proposal1Id }),
    });
    assert.equal((await launchAttempt(analyst.authz)).status, 403);
    assert.equal((await launchAttempt(operator.authz)).status, 403);

    // Cross-workspace proposal/launch access returns 404
    const oppB = await createOpportunity(base, authzB, 'wsb-opp');
    assert.equal((await req(base, `/api/v1/opportunities/${oppLaunch}/launch`, {
      method: 'POST', headers: authzB, body: JSON.stringify({ portfolioId: portfolioB, name: 'Cross', slug: `cross-${suffix}`, proposalId: proposal1Id }),
    })).status, 404);
    assert.equal((await req(base, `/api/v1/opportunities/${oppB}/launch`, {
      method: 'POST', headers: authzB, body: JSON.stringify({ portfolioId: portfolioB, name: 'Cross Prop', slug: `cross-prop2-${suffix}`, proposalId: proposal1Id }),
    })).status, 404);
    assert.equal((await req(base, `/api/v1/opportunities/${oppB}/launch-proposals/${proposal1Id}/approve`, { method: 'POST', headers: authzB })).status, 404);

    // Workspace B scoring config isolation
    assert.deepEqual((await req(base, '/api/v1/opportunity-scoring-configs', { headers: authzB })).body, []);
    assert.equal((await req(base, `/api/v1/opportunities/${oppB}/score`, {
      method: 'POST', headers: authzB, body: JSON.stringify({ ...SCORE_DIMS, scoringVersion: '2.0.0' }),
    })).status, 400);
    const scoreBDefault = await req(base, `/api/v1/opportunities/${oppB}/score`, { method: 'POST', headers: authzB, body: JSON.stringify(SCORE_DIMS) });
    assert.equal(scoreBDefault.status, 201);
    assert.equal((scoreBDefault.body as { scoringVersion: string }).scoringVersion, '1.0.0');

    // Successful launch + Idempotency-Key replay + domain idempotency
    const headerKey = `hk-launch-${suffix}`;
    const launchPayload = JSON.stringify({ portfolioId: portfolioA, name: 'Launch Site', slug: `launch-site-final-${suffix}`, proposalId: proposal1Id });
    const launchOk = await req(base, `/api/v1/opportunities/${oppLaunch}/launch`, { method: 'POST', headers: { ...ownerA.authz, 'idempotency-key': headerKey }, body: launchPayload });
    assert.equal(launchOk.status, 201);
    const launchOkBody = launchOk.body as { asset: { id: string }; launchProposalId: string; alreadyLaunched: boolean };
    assert.equal(launchOkBody.alreadyLaunched, false);
    assert.equal(launchOkBody.launchProposalId, proposal1Id);
    assert.equal(await getOpportunityStatus(base, ownerA.authz, oppLaunch), 'launched');

    const headerReplay = await req(base, `/api/v1/opportunities/${oppLaunch}/launch`, { method: 'POST', headers: { ...ownerA.authz, 'idempotency-key': headerKey }, body: launchPayload });
    assert.equal(headerReplay.headers.get('x-idempotent-replay'), 'true');
    assert.equal((headerReplay.body as { asset: { id: string } }).asset.id, launchOkBody.asset.id);

    const keyConflict = await req(base, `/api/v1/opportunities/${oppLaunch}/launch`, {
      method: 'POST', headers: { ...ownerA.authz, 'idempotency-key': headerKey },
      body: JSON.stringify({ portfolioId: portfolioA, name: 'Different Body', slug: `diff-body-${suffix}`, proposalId: proposal1Id }),
    });
    assert.equal(keyConflict.status, 409);

    const domainReplay = await req(base, `/api/v1/opportunities/${oppLaunch}/launch`, { method: 'POST', headers: ownerA.authz, body: launchPayload });
    assert.equal(domainReplay.status, 201);
    const domainReplayBody = domainReplay.body as { asset: { id: string }; alreadyLaunched: boolean };
    assert.equal(domainReplayBody.asset.id, launchOkBody.asset.id);
    assert.equal(domainReplayBody.alreadyLaunched, true);

    const assetCount = await withWorkspaceContext(ds, { workspaceId: wsA }, async (m) => {
      const r = await m.query(`SELECT count(*)::int as n FROM assets WHERE workspace_id=$1 AND portfolio_id=$2 AND slug=$3`, [wsA, portfolioA, `launch-site-final-${suffix}`]);
      return Number(r[0].n);
    });
    assert.equal(assetCount, 1);

    // Concurrent launches without Idempotency-Key header serialize on proposal lock and create one asset
    const oppConcurrent = await createOpportunity(base, ownerA.authz, 'concurrent-opp');
    assert.equal((await req(base, `/api/v1/opportunities/${oppConcurrent}/score`, { method: 'POST', headers: ownerA.authz, body: JSON.stringify(SCORE_DIMS) })).status, 201);
    const propConc = await req(base, `/api/v1/opportunities/${oppConcurrent}/launch-proposal`, {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ portfolioId: portfolioA, name: 'Concurrent Site', slug: `conc-prop-${suffix}` }),
    });
    assert.equal(propConc.status, 201);
    const propConcId = (propConc.body as { proposal: { id: string } }).proposal.id;
    assert.equal((await req(base, `/api/v1/opportunities/${oppConcurrent}/launch-proposals/${propConcId}/approve`, { method: 'POST', headers: ownerA.authz })).status, 201);
    const concSlug = `conc-site-${suffix}`;
    const concResults = await Promise.all([
      req(base, `/api/v1/opportunities/${oppConcurrent}/launch`, { method: 'POST', headers: ownerA.authz, body: JSON.stringify({ portfolioId: portfolioA, name: 'Concurrent Site', slug: concSlug, proposalId: propConcId }) }),
      req(base, `/api/v1/opportunities/${oppConcurrent}/launch`, { method: 'POST', headers: ownerA.authz, body: JSON.stringify({ portfolioId: portfolioA, name: 'Concurrent Site', slug: concSlug, proposalId: propConcId }) }),
      req(base, `/api/v1/opportunities/${oppConcurrent}/launch`, { method: 'POST', headers: ownerA.authz, body: JSON.stringify({ portfolioId: portfolioA, name: 'Concurrent Site', slug: concSlug, proposalId: propConcId }) }),
    ]);
    for (const r of concResults) {
      assert.equal(r.status, 201);
    }
    const concAssetIds = new Set(concResults.map((r) => (r.body as { asset: { id: string } }).asset.id));
    assert.equal(concAssetIds.size, 1);
    const concAssetCount = await withWorkspaceContext(ds, { workspaceId: wsA }, async (m) => {
      const r = await m.query(`SELECT count(*)::int as n FROM assets WHERE workspace_id=$1 AND slug=$2`, [wsA, concSlug]);
      return Number(r[0].n);
    });
    assert.equal(concAssetCount, 1);

    // Provider quota config API
    assert.equal((await req(base, '/api/v1/provider-quota-configs', { headers: ownerA.authz })).status, 200);
    assert.equal((await req(base, '/api/v1/provider-quota-configs', { headers: analyst.authz })).status, 403);
    assert.equal((await req(base, '/api/v1/provider-quota-configs', {
      method: 'POST', headers: analyst.authz, body: JSON.stringify({ providerId: 'google-trends', maxRequests: 5 }),
    })).status, 403);
    const quotaBad = await req(base, '/api/v1/provider-quota-configs', {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ providerId: 'BAD', maxRequests: 5 }),
    });
    assert.equal(quotaBad.status, 400);
    await withWorkspaceContext(ds, { workspaceId: wsA }, (m) =>
      m.query('DELETE FROM provider_quota_configs WHERE workspace_id = $1 AND provider_id = $2', [wsA, 'google-trends']));
    const quotaCreate = await req(base, '/api/v1/provider-quota-configs', {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ providerId: 'google-trends', maxRequests: 2, maxCost: 10 }),
    });
    assert.equal(quotaCreate.status, 201);
    const quotaList = await req(base, '/api/v1/provider-quota-configs', { headers: ownerA.authz });
    const quotaRows = (quotaList.body as Array<Record<string, unknown>>);
    assert.ok(quotaRows.some((r) => r.providerId === 'google-trends' && r.maxRequests === 2 && r.maxCost === '10.0000'));
    const quotaDuplicate = await req(base, '/api/v1/provider-quota-configs', {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ providerId: 'google-trends', maxRequests: 9 }),
    });
    assert.equal(quotaDuplicate.status, 409);
    const quotaRowId = (quotaRows.find((r) => r.providerId === 'google-trends') as { id: string }).id;
    const quotaActivate = await req(base, `/api/v1/provider-quota-configs/${quotaRowId}/activate`, { method: 'POST', headers: ownerA.authz });
    assert.equal(quotaActivate.status, 201);
    const quotaAfterActivate = await req(base, '/api/v1/provider-quota-configs?providerId=google-trends', { headers: ownerA.authz });
    assert.equal(((quotaAfterActivate.body as Array<Record<string, unknown>>)[0] as { isActive: boolean }).isActive, true);
    const wsBQuotaList = await req(base, '/api/v1/provider-quota-configs', { headers: authzB });
    assert.equal((wsBQuotaList.body as unknown[]).length, 0);

    const claimKey = `signal:claim-${suffix}`;
    const claimFirst = await withWorkspaceContext(ds, { workspaceId: wsA }, async (m) => claimBusinessIdempotencyKey(m, wsA, claimKey));
    assert.equal(claimFirst, true);
    const claimSecond = await withWorkspaceContext(ds, { workspaceId: wsA }, async (m) => claimBusinessIdempotencyKey(m, wsA, claimKey));
    assert.equal(claimSecond, false);

    // Job progress and cross-workspace provider isolation
    const jobCreate = await req(base, '/api/v1/signals/collect', {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ provider: 'google-trends', query: 'ai tools' }),
    });
    assert.equal(jobCreate.status, 201);
    const jobId = (jobCreate.body as { jobId: string }).jobId;
    const progress = await req(base, `/api/v1/intelligence/jobs/${jobId}/progress`, { headers: ownerA.authz });
    assert.equal(progress.status, 200);
    const progressBody = progress.body as Record<string, unknown>;
    assert.equal(progressBody.jobId, jobId);
    assert.equal(progressBody.status, 'queued');
    assert.equal(progressBody.percent, 0);
    assert.equal(progressBody.isTerminal, false);
    assert.equal(progressBody.canCancel, true);
    assert.equal(progressBody.canRetry, false);
    assert.ok(Array.isArray(progressBody.events));
    assert.equal((await req(base, `/api/v1/intelligence/jobs/${jobId}/progress`, { headers: analyst.authz })).status, 403);
    assert.equal((await req(base, `/api/v1/intelligence/jobs/${jobId}/progress`, { headers: authzB })).status, 404);
    assert.equal((await req(base, `/api/v1/provider-quota-configs/${quotaRowId}/activate`, { method: 'POST', headers: authzB })).status, 404);
    const srcA = await req(base, '/api/v1/signal-sources', {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ key: `oi-src-${suffix}`, name: 'OI Source', type: 'google-trends', config: {} }),
    });
    assert.equal(srcA.status, 201);
    const crossCollect = await req(base, '/api/v1/signals/collect', {
      method: 'POST', headers: authzB, body: JSON.stringify({ sourceId: (srcA.body as { id: string }).id }),
    });
    assert.equal(crossCollect.status, 404);
    const wsBQuotaCreate = await req(base, '/api/v1/provider-quota-configs', {
      method: 'POST', headers: authzB, body: JSON.stringify({ providerId: 'google-trends', maxRequests: 5 }),
    });
    assert.equal(wsBQuotaCreate.status, 201);
    const wsBQuotaListAfter = await req(base, '/api/v1/provider-quota-configs', { headers: authzB });
    assert.equal((wsBQuotaListAfter.body as unknown[]).length, 1);

    const cancelCreate = await req(base, '/api/v1/signals/collect', {
      method: 'POST', headers: ownerA.authz, body: JSON.stringify({ provider: 'google-trends', query: 'cancel-queue-check' }),
    });
    assert.equal(cancelCreate.status, 201);
    const cancelJobId = (cancelCreate.body as { jobId: string }).jobId;
    const outboxRow = await withWorkspaceContext(ds, { workspaceId: wsA }, async (m) => {
      const rows = await m.query(
        `UPDATE outbox_events SET published_at = now()
          WHERE workspace_id = $1 AND aggregate_type = 'intelligence_job' AND aggregate_id = $2
            AND published_at IS NULL
          RETURNING id, event_type`,
        [wsA, cancelJobId],
      );
      const normalized = Array.isArray(rows[0]) ? rows[0] : rows;
      return normalized[0] as { id: string; event_type: string } | undefined;
    });
    assert.ok(outboxRow);
    const cancelRedis = new IORedis(process.env.REDIS_URL || 'redis://127.0.0.1:6379');
    const cancelQueue = new Queue(queueForEvent(outboxRow.event_type), { connection: cancelRedis });
    try {
      await cancelQueue.add(outboxRow.event_type, { eventId: outboxRow.id, aggregateId: cancelJobId }, { jobId: outboxRow.id });
      assert.ok(await cancelQueue.getJob(outboxRow.id));
      const cancelRes = await req(base, `/api/v1/intelligence/jobs/${cancelJobId}/cancel`, { method: 'POST', headers: ownerA.authz });
      assert.equal(cancelRes.status, 201);
      assert.deepEqual(cancelRes.body, { cancelled: true, jobId: cancelJobId, status: 'cancelled', removedQueueJobs: 1 });
      assert.equal(await cancelQueue.getJob(outboxRow.id), undefined);
      const cancelledProgress = await req(base, `/api/v1/intelligence/jobs/${cancelJobId}/progress`, { headers: ownerA.authz });
      assert.equal((cancelledProgress.body as { status: string }).status, 'cancelled');
      const secondCancel = await req(base, `/api/v1/intelligence/jobs/${cancelJobId}/cancel`, { method: 'POST', headers: ownerA.authz });
      assert.equal((secondCancel.body as { cancelled: boolean }).cancelled, false);
    } finally {
      await cancelQueue.close();
      await cancelRedis.quit();
    }

    console.log('opportunity lifecycle and scoring integration suite: OK');
  } finally {
    await close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
