import { MigrationInterface, QueryRunner } from 'typeorm';

const TABLES = [
  'sponsorship_advertisers',
  'sponsorship_campaigns',
  'sponsorship_placements',
  'sponsorship_creatives',
  'sponsorship_deliveries',
  'sponsorship_invoices',
  'lead_recipients',
  'lead_events',
  'lead_disputes',
];

export class CreateSponsorshipsAndLeads1730000036000 implements MigrationInterface {
  name = 'CreateSponsorshipsAndLeads1730000036000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE sponsorship_advertisers (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        name varchar(160) NOT NULL,
        slug varchar(120) NOT NULL,
        contact_email varchar(255),
        status varchar(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','archived')),
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz,
        CONSTRAINT uq_sponsorship_advertisers_slug UNIQUE (workspace_id, slug),
        CONSTRAINT uq_sponsorship_advertisers_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE sponsorship_campaigns (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        advertiser_id uuid NOT NULL,
        name varchar(160) NOT NULL,
        slug varchar(120) NOT NULL,
        status varchar(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','paused','completed','cancelled')),
        budget_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (budget_amount >= 0),
        currency char(3) NOT NULL DEFAULT 'USD',
        starts_at timestamptz,
        ends_at timestamptz,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_sponsorship_campaigns_advertiser FOREIGN KEY (workspace_id, advertiser_id) REFERENCES sponsorship_advertisers (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT uq_sponsorship_campaigns_slug UNIQUE (workspace_id, slug),
        CONSTRAINT uq_sponsorship_campaigns_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE sponsorship_placements (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        campaign_id uuid NOT NULL,
        asset_id uuid,
        name varchar(160) NOT NULL,
        slot_key varchar(100) NOT NULL,
        format varchar(40) NOT NULL CHECK (format IN ('banner','native','sponsored_post','video')),
        rate_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (rate_amount >= 0),
        currency char(3) NOT NULL DEFAULT 'USD',
        status varchar(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','available','booked','delivered','cancelled')),
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_sponsorship_placements_campaign FOREIGN KEY (workspace_id, campaign_id) REFERENCES sponsorship_campaigns (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT fk_sponsorship_placements_asset FOREIGN KEY (workspace_id, asset_id) REFERENCES assets (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT uq_sponsorship_placements_slot UNIQUE (workspace_id, campaign_id, slot_key),
        CONSTRAINT uq_sponsorship_placements_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE sponsorship_creatives (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        campaign_id uuid NOT NULL,
        placement_id uuid,
        name varchar(160) NOT NULL,
        asset_url varchar(1000) NOT NULL,
        format varchar(40) NOT NULL CHECK (format IN ('banner','native','sponsored_post','video')),
        status varchar(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending_review','approved','rejected')),
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_sponsorship_creatives_campaign FOREIGN KEY (workspace_id, campaign_id) REFERENCES sponsorship_campaigns (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT fk_sponsorship_creatives_placement FOREIGN KEY (workspace_id, placement_id) REFERENCES sponsorship_placements (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT uq_sponsorship_creatives_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE sponsorship_deliveries (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        placement_id uuid NOT NULL,
        creative_id uuid NOT NULL,
        delivered_at timestamptz NOT NULL DEFAULT now(),
        impressions bigint NOT NULL DEFAULT 0 CHECK (impressions >= 0),
        clicks bigint NOT NULL DEFAULT 0 CHECK (clicks >= 0),
        status varchar(20) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','delivered','verified','disputed')),
        proof jsonb NOT NULL DEFAULT '{}'::jsonb,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_sponsorship_deliveries_placement FOREIGN KEY (workspace_id, placement_id) REFERENCES sponsorship_placements (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT fk_sponsorship_deliveries_creative FOREIGN KEY (workspace_id, creative_id) REFERENCES sponsorship_creatives (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT uq_sponsorship_deliveries_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE sponsorship_invoices (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        campaign_id uuid NOT NULL,
        invoice_number varchar(80) NOT NULL,
        amount numeric(14,2) NOT NULL CHECK (amount > 0),
        currency char(3) NOT NULL DEFAULT 'USD',
        status varchar(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','issued','paid','void')),
        issued_at timestamptz,
        due_at timestamptz,
        paid_at timestamptz,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_sponsorship_invoices_campaign FOREIGN KEY (workspace_id, campaign_id) REFERENCES sponsorship_campaigns (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT uq_sponsorship_invoices_number UNIQUE (workspace_id, invoice_number),
        CONSTRAINT uq_sponsorship_invoices_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE lead_recipients (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        email varchar(255) NOT NULL,
        name varchar(160),
        phone varchar(60),
        consent_status varchar(20) NOT NULL DEFAULT 'none' CHECK (consent_status IN ('none','granted','withdrawn')),
        consent_source varchar(120),
        consent_at timestamptz,
        consent_expires_at timestamptz,
        retention_until timestamptz NOT NULL,
        status varchar(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','suppressed','deleted')),
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz,
        CONSTRAINT uq_lead_recipients_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX uq_lead_recipients_email
        ON lead_recipients (workspace_id, lower(email)) WHERE deleted_at IS NULL
    `);
    await queryRunner.query(`
      CREATE TABLE lead_events (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        recipient_id uuid NOT NULL,
        event_type varchar(40) NOT NULL CHECK (event_type IN ('form_submit','newsletter','contact','inbound')),
        source_url varchar(1000),
        campaign_ref varchar(120),
        payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        occurred_at timestamptz NOT NULL DEFAULT now(),
        status varchar(20) NOT NULL DEFAULT 'received' CHECK (status IN ('received','validated','qualified','accepted','rejected','disputed')),
        validation_errors jsonb NOT NULL DEFAULT '[]'::jsonb,
        retention_until timestamptz NOT NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_lead_events_recipient FOREIGN KEY (workspace_id, recipient_id) REFERENCES lead_recipients (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT uq_lead_events_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE lead_disputes (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        lead_event_id uuid NOT NULL,
        reason text NOT NULL,
        status varchar(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open','upheld','rejected')),
        resolution_note text,
        created_by uuid,
        resolved_by uuid,
        resolved_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_lead_disputes_event FOREIGN KEY (workspace_id, lead_event_id) REFERENCES lead_events (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT uq_lead_disputes_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_sponsorship_campaigns_advertiser ON sponsorship_campaigns (workspace_id, advertiser_id)`);
    await queryRunner.query(`CREATE INDEX idx_sponsorship_placements_campaign ON sponsorship_placements (workspace_id, campaign_id)`);
    await queryRunner.query(`CREATE INDEX idx_sponsorship_deliveries_placement ON sponsorship_deliveries (workspace_id, placement_id)`);
    await queryRunner.query(`CREATE INDEX idx_lead_events_recipient_status ON lead_events (workspace_id, recipient_id, status)`);
    for (const table of TABLES) {
      await queryRunner.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
      await queryRunner.query(`ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`);
      await queryRunner.query(`
        CREATE POLICY tenant_isolation ON ${table}
          USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
          WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
      `);
    }
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
          GRANT SELECT, INSERT, UPDATE, DELETE ON ${TABLES.join(', ')} TO adverse_app;
        END IF;
      END
      $$
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [...TABLES].reverse()) {
      await queryRunner.query(`DROP TABLE IF EXISTS ${table}`);
    }
  }
}
