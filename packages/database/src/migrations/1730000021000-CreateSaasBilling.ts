import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSaasBilling1730000021000 implements MigrationInterface {
  name = 'CreateSaasBilling1730000021000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE billing_account_status_enum AS ENUM ('active','suspended','closed'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE billing_invoice_status_enum AS ENUM ('draft','open','paid','void','uncollectible'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE billing_payment_status_enum AS ENUM ('pending','succeeded','failed'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE billing_dunning_status_enum AS ENUM ('retrying','exhausted','resolved'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`
      CREATE TABLE billing_accounts (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        provider_key varchar(80) NOT NULL DEFAULT 'manual',
        external_customer_id varchar(255),
        billing_email varchar(320),
        currency varchar(3) NOT NULL DEFAULT 'USD',
        status billing_account_status_enum NOT NULL DEFAULT 'active',
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_billing_accounts_workspace ON billing_accounts (workspace_id)`);
    await queryRunner.query(`
      CREATE TABLE billing_invoices (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        account_id uuid NOT NULL REFERENCES billing_accounts(id) ON DELETE CASCADE,
        provider_key varchar(80) NOT NULL,
        provider_invoice_id varchar(255),
        number varchar(80) NOT NULL,
        status billing_invoice_status_enum NOT NULL DEFAULT 'draft',
        currency varchar(3) NOT NULL DEFAULT 'USD',
        subtotal numeric(24,6) NOT NULL DEFAULT 0,
        tax numeric(24,6) NOT NULL DEFAULT 0,
        total numeric(24,6) NOT NULL DEFAULT 0,
        amount_paid numeric(24,6) NOT NULL DEFAULT 0,
        amount_due numeric(24,6) NOT NULL DEFAULT 0,
        plan_key varchar(60),
        period_start timestamptz,
        period_end timestamptz,
        due_at timestamptz,
        paid_at timestamptz,
        voided_at timestamptz,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_billing_invoices_workspace_number ON billing_invoices (workspace_id, number)`);
    await queryRunner.query(`CREATE INDEX idx_billing_invoices_workspace_status ON billing_invoices (workspace_id, status, created_at DESC)`);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_billing_invoices_provider_id ON billing_invoices (provider_key, provider_invoice_id)`);
    await queryRunner.query(`
      CREATE TABLE billing_invoice_lines (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        invoice_id uuid NOT NULL REFERENCES billing_invoices(id) ON DELETE CASCADE,
        description varchar(240) NOT NULL,
        quantity integer NOT NULL DEFAULT 1,
        unit_amount numeric(24,6) NOT NULL,
        amount numeric(24,6) NOT NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_billing_invoice_lines_invoice ON billing_invoice_lines (workspace_id, invoice_id, created_at)`);
    await queryRunner.query(`
      CREATE TABLE billing_payment_attempts (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        invoice_id uuid NOT NULL REFERENCES billing_invoices(id) ON DELETE CASCADE,
        provider_key varchar(80) NOT NULL,
        status billing_payment_status_enum NOT NULL DEFAULT 'pending',
        amount numeric(24,6) NOT NULL,
        provider_payment_id varchar(255),
        failure_code varchar(80),
        failure_message text,
        attempted_at timestamptz NOT NULL DEFAULT now(),
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_billing_payment_attempts_invoice ON billing_payment_attempts (workspace_id, invoice_id, attempted_at DESC)`);
    await queryRunner.query(`
      CREATE TABLE billing_dunning_states (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        invoice_id uuid NOT NULL REFERENCES billing_invoices(id) ON DELETE CASCADE,
        status billing_dunning_status_enum NOT NULL DEFAULT 'retrying',
        stage integer NOT NULL DEFAULT 1,
        attempts integer NOT NULL DEFAULT 0,
        max_attempts integer NOT NULL DEFAULT 3,
        next_retry_at timestamptz,
        last_error text,
        resolved_at timestamptz,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_billing_dunning_states_invoice ON billing_dunning_states (workspace_id, invoice_id)`);
    await queryRunner.query(`
      DO $$
      DECLARE t text;
      BEGIN
        FOREACH t IN ARRAY ARRAY['billing_accounts','billing_invoices','billing_invoice_lines','billing_payment_attempts','billing_dunning_states'] LOOP
          EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
          EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
          EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (workspace_id = NULLIF(current_setting(''app.workspace_id'', true), '''')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting(''app.workspace_id'', true), '''')::uuid)', t);
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
            EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO adverse_app', t);
          END IF;
        END LOOP;
      END;
      $$
    `);
    await queryRunner.query(`
      INSERT INTO billing_accounts (workspace_id, provider_key, currency, status)
      SELECT id, 'manual', 'USD', 'active' FROM workspaces
      ON CONFLICT (workspace_id) DO NOTHING
    `);
    await queryRunner.query(`
      UPDATE workspace_roles wr
      SET permissions = (
        SELECT COALESCE(jsonb_agg(DISTINCT permission), '[]'::jsonb)
        FROM jsonb_array_elements_text(
          wr.permissions || '["billing.read","billing.manage"]'::jsonb
        ) AS permission
      )
      WHERE is_system = true AND key IN ('admin', 'operator')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE workspace_roles wr
      SET permissions = (
        SELECT COALESCE(jsonb_agg(permission), '[]'::jsonb)
        FROM jsonb_array_elements_text(wr.permissions) AS permission
        WHERE permission <> ALL (ARRAY['billing.read','billing.manage'])
      )
      WHERE is_system = true AND key IN ('admin', 'operator')
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS billing_dunning_states`);
    await queryRunner.query(`DROP TABLE IF EXISTS billing_payment_attempts`);
    await queryRunner.query(`DROP TABLE IF EXISTS billing_invoice_lines`);
    await queryRunner.query(`DROP TABLE IF EXISTS billing_invoices`);
    await queryRunner.query(`DROP TABLE IF EXISTS billing_accounts`);
    await queryRunner.query(`DROP TYPE IF EXISTS billing_dunning_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS billing_payment_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS billing_invoice_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS billing_account_status_enum`);
  }
}
