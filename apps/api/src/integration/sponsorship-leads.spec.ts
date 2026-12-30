import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AppDataSource, withWorkspaceContext } from '@adverse/database';
import { bootstrapOwner, createSeededWorkspace, req, startIntegrationApp } from './harness';

async function main() {
  const { base, close } = await startIntegrationApp();
  const ds = AppDataSource.isInitialized ? AppDataSource : await AppDataSource.initialize();
  try {
    const owner = await bootstrapOwner(base);
    const authz = owner.authz;
    const workspaceId = owner.workspaceId;
    const other = await createSeededWorkspace(base, 'owner', 'SL Other');
    const authzB = other.authz;
    const analyst = await createSeededWorkspace(base, 'analyst', 'SL Analyst');
    const analystAuthz = analyst.authz;
    const suffix = randomUUID().slice(0, 8);
    const future = new Date(Date.now() + 30 * 24 * 3600_000).toISOString();

    assert.equal((await req(base, '/api/v1/sponsorship/advertisers', { headers: authz })).status, 200);
    assert.equal((await req(base, '/api/v1/sponsorship/advertisers', {
      method: 'POST', headers: analystAuthz, body: JSON.stringify({ name: 'No', slug: `no-${suffix}` }),
    })).status, 403);
    const adv = await req(base, '/api/v1/sponsorship/advertisers', {
      method: 'POST', headers: authz, body: JSON.stringify({ name: 'Acme', slug: `acme-${suffix}`, contactEmail: 'ops@acme.test' }),
    });
    assert.equal(adv.status, 201);
    const advId = (adv.body as { id: string }).id;
    assert.equal((await req(base, '/api/v1/sponsorship/advertisers', {
      method: 'POST', headers: authz, body: JSON.stringify({ name: 'Acme Dup', slug: `acme-${suffix}` }),
    })).status, 409);
    assert.equal(((await req(base, '/api/v1/sponsorship/advertisers', { headers: authzB })).body as unknown[]).length, 0);

    const camp = await req(base, '/api/v1/sponsorship/campaigns', {
      method: 'POST', headers: authz, body: JSON.stringify({ advertiserId: advId, name: 'Launch', slug: `launch-${suffix}`, budgetAmount: '2500.50', currency: 'USD' }),
    });
    assert.equal(camp.status, 201);
    const campId = (camp.body as { id: string }).id;
    assert.equal((await req(base, `/api/v1/sponsorship/campaigns/${campId}/status`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'active' }),
    })).status, 400);
    assert.equal((await req(base, `/api/v1/sponsorship/advertisers/${advId}/status`, {
      method: 'POST', headers: authzB, body: JSON.stringify({ status: 'active' }),
    })).status, 404);
    assert.equal((await req(base, `/api/v1/sponsorship/advertisers/${advId}/status`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'active' }),
    })).status, 201);
    assert.equal((await req(base, `/api/v1/sponsorship/campaigns/${campId}/status`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'active' }),
    })).status, 201);

    const placement = await req(base, '/api/v1/sponsorship/placements', {
      method: 'POST', headers: authz,
      body: JSON.stringify({ campaignId: campId, name: 'Home Hero', slotKey: 'home-hero', format: 'banner', rateAmount: '500.00', status: 'available' }),
    });
    assert.equal(placement.status, 201);
    const placementId = (placement.body as { id: string }).id;
    assert.equal((await req(base, '/api/v1/sponsorship/placements', {
      method: 'POST', headers: authz,
      body: JSON.stringify({ campaignId: campId, name: 'Dup', slotKey: 'home-hero', format: 'banner' }),
    })).status, 409);
    assert.equal((await req(base, `/api/v1/sponsorship/placements/${placementId}/status`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'booked' }),
    })).status, 201);

    const creative = await req(base, '/api/v1/sponsorship/creatives', {
      method: 'POST', headers: authz,
      body: JSON.stringify({ campaignId: campId, placementId, name: 'Banner', assetUrl: 'https://cdn.example.com/banner.png', format: 'banner' }),
    });
    assert.equal(creative.status, 201);
    const creativeId = (creative.body as { id: string }).id;
    assert.equal((await req(base, '/api/v1/sponsorship/deliveries', {
      method: 'POST', headers: authz, body: JSON.stringify({ placementId, creativeId, impressions: 100, clicks: 5 }),
    })).status, 400);
    assert.equal((await req(base, `/api/v1/sponsorship/creatives/${creativeId}/review`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'approved' }),
    })).status, 201);
    assert.equal((await req(base, '/api/v1/sponsorship/deliveries', {
      method: 'POST', headers: authz, body: JSON.stringify({ placementId, creativeId, impressions: 100, clicks: 150 }),
    })).status, 400);
    const delivery = await req(base, '/api/v1/sponsorship/deliveries', {
      method: 'POST', headers: authz, body: JSON.stringify({ placementId, creativeId, impressions: 100, clicks: 5 }),
    });
    assert.equal(delivery.status, 201);
    assert.equal((await req(base, `/api/v1/sponsorship/deliveries/${(delivery.body as { id: string }).id}/status`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'verified' }),
    })).status, 201);

    const invoice = await req(base, '/api/v1/sponsorship/invoices', {
      method: 'POST', headers: authz,
      body: JSON.stringify({ campaignId: campId, invoiceNumber: `INV-${suffix}`, amount: '500.00', currency: 'USD' }),
    });
    assert.equal(invoice.status, 201);
    const invoiceId = (invoice.body as { id: string }).id;
    assert.equal((await req(base, `/api/v1/sponsorship/invoices/${invoiceId}/status`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'paid' }),
    })).status, 400);
    assert.equal((await req(base, `/api/v1/sponsorship/invoices/${invoiceId}/status`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'issued' }),
    })).status, 201);
    assert.equal((await req(base, `/api/v1/sponsorship/invoices/${invoiceId}/status`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'paid' }),
    })).status, 201);

    assert.equal((await req(base, '/api/v1/leads/recipients', {
      method: 'POST', headers: authz, body: JSON.stringify({ email: 'bad-email', retentionUntil: future }),
    })).status, 400);
    assert.equal((await req(base, '/api/v1/leads/recipients', {
      method: 'POST', headers: authz, body: JSON.stringify({ email: 'past@example.com', retentionUntil: new Date(Date.now() - 3600_000).toISOString() }),
    })).status, 400);
    assert.equal((await req(base, '/api/v1/leads/recipients', {
      method: 'POST', headers: authz, body: JSON.stringify({ email: 'noconsent@example.com', retentionUntil: future, consentStatus: 'granted' }),
    })).status, 400);
    const recipient = await req(base, '/api/v1/leads/recipients', {
      method: 'POST', headers: authz,
      body: JSON.stringify({ email: `lead-${suffix}@example.com`, retentionUntil: future, consentStatus: 'granted', consentSource: 'landing_page', consentAt: new Date().toISOString() }),
    });
    assert.equal(recipient.status, 201);
    const recipientId = (recipient.body as { id: string }).id;
    assert.equal((await req(base, '/api/v1/leads/recipients', {
      method: 'POST', headers: authz, body: JSON.stringify({ email: `lead-${suffix}@example.com`, retentionUntil: future }),
    })).status, 409);
    assert.equal(((await req(base, '/api/v1/leads/recipients', { headers: authzB })).body as unknown[]).length, 0);

    const lead = await req(base, '/api/v1/leads/events', {
      method: 'POST', headers: authz, body: JSON.stringify({ recipientId, eventType: 'form_submit', sourceUrl: 'https://example.com/form' }),
    });
    assert.equal(lead.status, 201);
    const leadId = (lead.body as { id: string }).id;
    assert.equal((lead.body as { status: string }).status, 'received');
    for (const status of ['validated', 'qualified', 'accepted']) {
      assert.equal((await req(base, `/api/v1/leads/events/${leadId}/transition`, {
        method: 'POST', headers: authz, body: JSON.stringify({ status }),
      })).status, 201);
    }
    assert.equal((await req(base, `/api/v1/leads/events/${leadId}/transition`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'disputed' }),
    })).status, 400);
    const dispute = await req(base, `/api/v1/leads/events/${leadId}/transition`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'disputed', reason: 'not requested' }),
    });
    assert.equal(dispute.status, 201);
    const disputes = (await req(base, '/api/v1/leads/disputes', { headers: authz })).body as Array<{ id: string; status: string }>;
    const disputeId = disputes.find((d) => d.status === 'open')!.id;
    assert.equal((await req(base, `/api/v1/leads/disputes/${disputeId}/resolve`, {
      method: 'POST', headers: authzB, body: JSON.stringify({ status: 'upheld' }),
    })).status, 404);
    assert.equal((await req(base, `/api/v1/leads/disputes/${disputeId}/resolve`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'upheld', resolutionNote: 'confirmed' }),
    })).status, 201);
    const leadAfter = (await req(base, '/api/v1/leads/events', { headers: authz })).body as Array<{ id: string; status: string }>;
    assert.equal(leadAfter.find((e) => e.id === leadId)?.status, 'rejected');

    assert.equal((await req(base, `/api/v1/leads/recipients/${recipientId}/consent`, {
      method: 'POST', headers: authz, body: JSON.stringify({ consentStatus: 'withdrawn' }),
    })).status, 201);
    const blockedLead = await req(base, '/api/v1/leads/events', {
      method: 'POST', headers: authz, body: JSON.stringify({ recipientId, eventType: 'newsletter' }),
    });
    assert.equal(blockedLead.status, 201);
    assert.equal((blockedLead.body as { status: string }).status, 'rejected');
    assert.ok(((blockedLead.body as { validationErrors: string[] }).validationErrors).some((e) => e.includes('consent')));

    const expiring = await req(base, '/api/v1/leads/recipients', {
      method: 'POST', headers: authz, body: JSON.stringify({ email: `expire-${suffix}@example.com`, retentionUntil: future }),
    });
    const expiringId = (expiring.body as { id: string }).id;
    await withWorkspaceContext(ds, { workspaceId }, async (m) => {
      await m.query(`UPDATE lead_recipients SET retention_until = now() - interval '1 day' WHERE workspace_id = $1 AND id = $2`, [workspaceId, expiringId]);
    });
    const sweep = await req(base, '/api/v1/leads/retention/sweep', { method: 'POST', headers: authz });
    assert.equal(sweep.status, 201);
    assert.ok((sweep.body as { suppressed: number }).suppressed >= 1);

    const auditCount = await withWorkspaceContext(ds, { workspaceId }, async (m) => {
      const r = await m.query(`SELECT count(*)::int AS n FROM audit_logs WHERE workspace_id = $1 AND action LIKE 'sponsorship.%' OR (workspace_id = $1 AND action LIKE 'leads.%')`, [workspaceId]);
      return Number(r[0].n);
    });
    assert.ok(auditCount >= 15);

    console.log('sponsorships and leads integration suite: OK');
  } finally {
    await close();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
