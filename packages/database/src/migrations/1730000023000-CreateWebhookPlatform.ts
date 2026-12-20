import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateWebhookPlatform1730000023000 implements MigrationInterface {
  name = 'CreateWebhookPlatform1730000023000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE webhook_endpoint_status_enum AS ENUM ('active','disabled'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE webhook_delivery_status_enum AS ENUM ('pending','succeeded','dead_letter'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`
      CREATE TABLE webhook_endpoints (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        name varchar(120) NOT NULL,
        url varchar(2048) NOT NULL,
        secret_ref varchar(255) NOT NULL,
        events jsonb NOT NULL DEFAULT '[]'::jsonb,
        status webhook_endpoint_status_enum NOT NULL DEFAULT 'active',
        created_by uuid REFERENCES users(id) ON DELETE SET NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_webhook_endpoints_workspace_name ON webhook_endpoints (workspace_id, name)`);
    await queryRunner.query(`CREATE INDEX idx_webhook_endpoints_workspace_status ON webhook_endpoints (workspace_id, status, created_at DESC)`);
    await queryRunner.query(`
      CREATE TABLE webhook_deliveries (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        endpoint_id uuid NOT NULL REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
        event_type varchar(150) NOT NULL,
        payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        status webhook_delivery_status_enum NOT NULL DEFAULT 'pending',
        attempts integer NOT NULL DEFAULT 0,
        max_attempts integer NOT NULL DEFAULT 3,
        next_attempt_at timestamptz NOT NULL DEFAULT now(),
        last_error text,
        response_status integer,
        delivered_at timestamptz,
        replay_of_id uuid REFERENCES webhook_deliveries(id) ON DELETE SET NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_webhook_deliveries_workspace_status ON webhook_deliveries (workspace_id, status, next_attempt_at)`);
    await queryRunner.query(`CREATE INDEX idx_webhook_deliveries_endpoint ON webhook_deliveries (workspace_id, endpoint_id, created_at DESC)`);
    await queryRunner.query(`
      DO $$
      DECLARE t text;
      BEGIN
        FOREACH t IN ARRAY ARRAY['webhook_endpoints','webhook_deliveries'] LOOP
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
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS webhook_deliveries`);
    await queryRunner.query(`DROP TABLE IF EXISTS webhook_endpoints`);
    await queryRunner.query(`DROP TYPE IF EXISTS webhook_delivery_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS webhook_endpoint_status_enum`);
  }
}
