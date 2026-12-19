import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateFinanceLedger1730000018000 implements MigrationInterface {
  name = 'CreateFinanceLedger1730000018000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE finance_account_type_enum AS ENUM ('asset','liability','equity','revenue','expense'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE finance_transaction_status_enum AS ENUM ('draft','posted'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE finance_entry_side_enum AS ENUM ('debit','credit'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE finance_recognition_status_enum AS ENUM ('estimated','confirmed','approved','payable','paid','cash_received'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE finance_cost_allocation_status_enum AS ENUM ('draft','approved'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`
      CREATE TABLE finance_accounts (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        code varchar(40) NOT NULL,
        name varchar(160) NOT NULL,
        type finance_account_type_enum NOT NULL,
        currency varchar(3) NOT NULL DEFAULT 'XXX',
        external_ref varchar(160),
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid,
        deleted_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, code)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE finance_transactions (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        transaction_key varchar(180) NOT NULL,
        source_type varchar(40),
        source_id uuid,
        description varchar(240) NOT NULL,
        currency varchar(3) NOT NULL DEFAULT 'XXX',
        status finance_transaction_status_enum NOT NULL DEFAULT 'draft',
        occurred_at timestamptz NOT NULL DEFAULT now(),
        posted_at timestamptz,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, transaction_key)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE finance_entries (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        transaction_id uuid NOT NULL REFERENCES finance_transactions(id) ON DELETE CASCADE,
        account_id uuid NOT NULL REFERENCES finance_accounts(id) ON DELETE RESTRICT,
        side finance_entry_side_enum NOT NULL,
        amount numeric(20,4) NOT NULL CHECK (amount > 0),
        currency varchar(3) NOT NULL DEFAULT 'XXX',
        recognition_status finance_recognition_status_enum NOT NULL DEFAULT 'estimated',
        asset_id uuid REFERENCES assets(id) ON DELETE SET NULL,
        attribution_id uuid REFERENCES monetization_attributions(id) ON DELETE SET NULL,
        source_type varchar(40),
        source_id uuid,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_finance_entries_transaction ON finance_entries (workspace_id, transaction_id)`);
    await queryRunner.query(`CREATE INDEX idx_finance_entries_recognition ON finance_entries (workspace_id, recognition_status, created_at)`);
    await queryRunner.query(`CREATE INDEX idx_finance_entries_asset ON finance_entries (workspace_id, asset_id, created_at) WHERE asset_id IS NOT NULL`);
    await queryRunner.query(`
      CREATE TABLE finance_recognition_events (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        entry_id uuid NOT NULL REFERENCES finance_entries(id) ON DELETE CASCADE,
        event_key varchar(180) NOT NULL,
        from_status finance_recognition_status_enum NOT NULL,
        to_status finance_recognition_status_enum NOT NULL,
        occurred_at timestamptz NOT NULL DEFAULT now(),
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, event_key)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_finance_recognition_events_entry ON finance_recognition_events (workspace_id, entry_id, occurred_at)`);
    await queryRunner.query(`
      CREATE TABLE finance_cost_allocations (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key varchar(80) NOT NULL,
        version integer NOT NULL CHECK (version > 0),
        period_start timestamptz NOT NULL,
        period_end timestamptz NOT NULL,
        amount numeric(20,4) NOT NULL CHECK (amount >= 0),
        currency varchar(3) NOT NULL DEFAULT 'XXX',
        allocation_basis varchar(40) NOT NULL DEFAULT 'even',
        asset_id uuid REFERENCES assets(id) ON DELETE SET NULL,
        status finance_cost_allocation_status_enum NOT NULL DEFAULT 'draft',
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid,
        approved_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, key, version),
        CHECK (period_start <= period_end)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_finance_cost_allocations_lookup ON finance_cost_allocations (workspace_id, key, version DESC)`);
    await queryRunner.query(`
      DO $$
      DECLARE t text;
      BEGIN
        FOREACH t IN ARRAY ARRAY['finance_accounts','finance_transactions','finance_entries','finance_recognition_events','finance_cost_allocations'] LOOP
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
      CREATE OR REPLACE FUNCTION reject_finance_entry_mutation()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        RAISE EXCEPTION 'finance ledger records are immutable';
      END;
      $$
    `);
    await queryRunner.query(`
      CREATE TRIGGER finance_entries_immutable
      BEFORE UPDATE OR DELETE ON finance_entries
      FOR EACH ROW EXECUTE FUNCTION reject_finance_entry_mutation()
    `);
    await queryRunner.query(`
      CREATE TRIGGER finance_recognition_events_immutable
      BEFORE UPDATE OR DELETE ON finance_recognition_events
      FOR EACH ROW EXECUTE FUNCTION reject_finance_entry_mutation()
    `);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION protect_posted_finance_transaction()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        IF TG_OP = 'DELETE' AND OLD.status = 'posted' THEN
          RAISE EXCEPTION 'posted finance transactions are immutable';
        END IF;
        IF TG_OP = 'UPDATE' AND OLD.status = 'posted' THEN
          RAISE EXCEPTION 'posted finance transactions are immutable';
        END IF;
        IF TG_OP = 'DELETE' THEN
          RETURN OLD;
        END IF;
        RETURN NEW;
      END;
      $$
    `);
    await queryRunner.query(`
      CREATE TRIGGER finance_transactions_posted_immutable
      BEFORE UPDATE OR DELETE ON finance_transactions
      FOR EACH ROW EXECUTE FUNCTION protect_posted_finance_transaction()
    `);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION protect_approved_cost_allocation()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        IF TG_OP = 'DELETE' AND OLD.status = 'approved' THEN
          RAISE EXCEPTION 'approved cost allocations are immutable';
        END IF;
        IF TG_OP = 'UPDATE' AND OLD.status = 'approved' THEN
          RAISE EXCEPTION 'approved cost allocations are immutable';
        END IF;
        IF TG_OP = 'DELETE' THEN
          RETURN OLD;
        END IF;
        RETURN NEW;
      END;
      $$
    `);
    await queryRunner.query(`
      CREATE TRIGGER finance_cost_allocations_approved_immutable
      BEFORE UPDATE OR DELETE ON finance_cost_allocations
      FOR EACH ROW EXECUTE FUNCTION protect_approved_cost_allocation()
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TRIGGER IF EXISTS finance_cost_allocations_approved_immutable ON finance_cost_allocations`);
    await queryRunner.query(`DROP TRIGGER IF EXISTS finance_transactions_posted_immutable ON finance_transactions`);
    await queryRunner.query(`DROP TRIGGER IF EXISTS finance_recognition_events_immutable ON finance_recognition_events`);
    await queryRunner.query(`DROP TRIGGER IF EXISTS finance_entries_immutable ON finance_entries`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS protect_approved_cost_allocation()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS protect_posted_finance_transaction()`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS reject_finance_entry_mutation()`);
    await queryRunner.query(`DROP TABLE IF EXISTS finance_cost_allocations`);
    await queryRunner.query(`DROP TABLE IF EXISTS finance_recognition_events`);
    await queryRunner.query(`DROP TABLE IF EXISTS finance_entries`);
    await queryRunner.query(`DROP TABLE IF EXISTS finance_transactions`);
    await queryRunner.query(`DROP TABLE IF EXISTS finance_accounts`);
    await queryRunner.query(`DROP TYPE IF EXISTS finance_cost_allocation_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS finance_recognition_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS finance_entry_side_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS finance_transaction_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS finance_account_type_enum`);
  }
}
