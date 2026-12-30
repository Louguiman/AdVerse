import { MigrationInterface, QueryRunner } from 'typeorm';

const TABLES = [
  'billing_catalogs',
  'billing_plans',
  'billing_prices',
  'billing_subscriptions',
  'billing_entitlements',
  'billing_usage_records',
  'billing_refunds',
  'billing_events',
  'billing_marketplace_provider_flows',
];

export class CreateBillingCatalogSubscriptions1730000037000 implements MigrationInterface {
  name = 'CreateBillingCatalogSubscriptions1730000037000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE billing_catalogs (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        catalog_kind varchar(40) NOT NULL CHECK (catalog_kind IN ('property_monetization','saas_billing')),
        key varchar(100) NOT NULL,
        name varchar(160) NOT NULL,
        status varchar(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','archived')),
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_billing_catalogs_key UNIQUE (workspace_id, catalog_kind, key),
        CONSTRAINT uq_billing_catalogs_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE billing_plans (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        catalog_id uuid NOT NULL,
        key varchar(100) NOT NULL,
        name varchar(160) NOT NULL,
        status varchar(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','archived')),
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_billing_plans_catalog FOREIGN KEY (workspace_id, catalog_id) REFERENCES billing_catalogs (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT uq_billing_plans_key UNIQUE (workspace_id, catalog_id, key),
        CONSTRAINT uq_billing_plans_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE billing_prices (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        plan_id uuid NOT NULL,
        key varchar(100) NOT NULL,
        amount numeric(14,2) NOT NULL CHECK (amount > 0),
        currency char(3) NOT NULL DEFAULT 'USD',
        billing_interval varchar(20) NOT NULL CHECK (billing_interval IN ('one_time','monthly','yearly')),
        status varchar(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','archived')),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_billing_prices_plan FOREIGN KEY (workspace_id, plan_id) REFERENCES billing_plans (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT uq_billing_prices_key UNIQUE (workspace_id, plan_id, key),
        CONSTRAINT uq_billing_prices_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE billing_subscriptions (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        plan_id uuid NOT NULL,
        price_id uuid NOT NULL,
        billing_account_id uuid,
        status varchar(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','past_due','cancelled')),
        starts_at timestamptz,
        ends_at timestamptz,
        cancelled_at timestamptz,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_billing_subscriptions_plan FOREIGN KEY (workspace_id, plan_id) REFERENCES billing_plans (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT fk_billing_subscriptions_price FOREIGN KEY (workspace_id, price_id) REFERENCES billing_prices (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT fk_billing_subscriptions_account FOREIGN KEY (workspace_id, billing_account_id) REFERENCES billing_accounts (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT uq_billing_subscriptions_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE billing_entitlements (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        subscription_id uuid NOT NULL,
        feature_key varchar(100) NOT NULL,
        limit_value integer CHECK (limit_value IS NULL OR limit_value >= 0),
        status varchar(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_billing_entitlements_subscription FOREIGN KEY (workspace_id, subscription_id) REFERENCES billing_subscriptions (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT uq_billing_entitlements_feature UNIQUE (workspace_id, subscription_id, feature_key),
        CONSTRAINT uq_billing_entitlements_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE billing_usage_records (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        subscription_id uuid NOT NULL,
        entitlement_id uuid,
        feature_key varchar(100) NOT NULL,
        quantity integer NOT NULL CHECK (quantity > 0),
        period_start timestamptz NOT NULL,
        period_end timestamptz NOT NULL,
        idempotency_key varchar(160) NOT NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_billing_usage_subscription FOREIGN KEY (workspace_id, subscription_id) REFERENCES billing_subscriptions (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT fk_billing_usage_entitlement FOREIGN KEY (workspace_id, entitlement_id) REFERENCES billing_entitlements (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT chk_billing_usage_period CHECK (period_end > period_start),
        CONSTRAINT uq_billing_usage_idempotency UNIQUE (workspace_id, idempotency_key),
        CONSTRAINT uq_billing_usage_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE billing_refunds (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        billing_invoice_id uuid NOT NULL,
        amount numeric(14,2) NOT NULL CHECK (amount > 0),
        currency char(3) NOT NULL DEFAULT 'USD',
        reason varchar(500) NOT NULL,
        status varchar(20) NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','rejected')),
        created_by uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_billing_refunds_invoice FOREIGN KEY (workspace_id, billing_invoice_id) REFERENCES billing_invoices (workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT uq_billing_refunds_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE billing_events (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        event_type varchar(100) NOT NULL,
        aggregate_type varchar(60) NOT NULL,
        aggregate_id uuid NOT NULL,
        payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_billing_events_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE billing_marketplace_provider_flows (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        provider_key varchar(80) NOT NULL,
        flow_type varchar(40) NOT NULL DEFAULT 'licensed_provider' CHECK (flow_type = 'licensed_provider'),
        license_ref varchar(255) NOT NULL,
        status varchar(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
        custody_prohibited boolean NOT NULL DEFAULT true CHECK (custody_prohibited = true),
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_billing_marketplace_flows UNIQUE (workspace_id, provider_key, flow_type),
        CONSTRAINT uq_billing_marketplace_flows_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_billing_usage_feature ON billing_usage_records (workspace_id, subscription_id, feature_key, period_start)`);
    await queryRunner.query(`CREATE INDEX idx_billing_events_aggregate ON billing_events (workspace_id, aggregate_type, aggregate_id)`);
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
