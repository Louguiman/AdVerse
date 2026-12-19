import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAnalyticsFoundation1730000019000 implements MigrationInterface {
  name = 'CreateAnalyticsFoundation1730000019000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE analytics_metric_status_enum AS ENUM ('draft','active','deprecated'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE analytics_metric_value_type_enum AS ENUM ('number','currency','percentage','duration'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE analytics_source_kind_enum AS ENUM ('web','sdk','import','integration','manual'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE analytics_source_status_enum AS ENUM ('draft','active','paused','archived'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE analytics_stream_status_enum AS ENUM ('draft','active','paused','archived'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE analytics_schema_status_enum AS ENUM ('draft','active','deprecated'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE analytics_event_status_enum AS ENUM ('received','validated','rejected','processed'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE analytics_ingestion_job_status_enum AS ENUM ('requested','running','succeeded','failed'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`
      CREATE TABLE analytics_metric_definitions (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key varchar(80) NOT NULL,
        version integer NOT NULL CHECK (version > 0),
        name varchar(160) NOT NULL,
        description text,
        unit varchar(20) NOT NULL DEFAULT 'count',
        value_type analytics_metric_value_type_enum NOT NULL DEFAULT 'number',
        aggregation varchar(20) NOT NULL DEFAULT 'sum',
        dimensions jsonb NOT NULL DEFAULT '[]'::jsonb,
        json_schema jsonb NOT NULL DEFAULT '{}'::jsonb,
        status analytics_metric_status_enum NOT NULL DEFAULT 'draft',
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid,
        activated_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, key, version)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE analytics_sources (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key varchar(80) NOT NULL,
        name varchar(160) NOT NULL,
        kind analytics_source_kind_enum NOT NULL,
        status analytics_source_status_enum NOT NULL DEFAULT 'draft',
        config jsonb NOT NULL DEFAULT '{}'::jsonb,
        secret_ref varchar(200),
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        deleted_at timestamptz,
        created_by uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, key)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE analytics_connections (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        source_id uuid NOT NULL REFERENCES analytics_sources(id) ON DELETE CASCADE,
        key varchar(80) NOT NULL,
        status analytics_source_status_enum NOT NULL DEFAULT 'draft',
        config jsonb NOT NULL DEFAULT '{}'::jsonb,
        secret_ref varchar(200),
        last_connected_at timestamptz,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        deleted_at timestamptz,
        created_by uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, key)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE analytics_streams (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        source_id uuid REFERENCES analytics_sources(id) ON DELETE SET NULL,
        key varchar(80) NOT NULL,
        name varchar(160) NOT NULL,
        event_type varchar(80) NOT NULL,
        status analytics_stream_status_enum NOT NULL DEFAULT 'draft',
        config jsonb NOT NULL DEFAULT '{}'::jsonb,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        deleted_at timestamptz,
        created_by uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, key)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE analytics_schemas (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        stream_id uuid NOT NULL REFERENCES analytics_streams(id) ON DELETE CASCADE,
        version integer NOT NULL CHECK (version > 0),
        json_schema jsonb NOT NULL DEFAULT '{}'::jsonb,
        status analytics_schema_status_enum NOT NULL DEFAULT 'draft',
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        activated_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, stream_id, version)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE analytics_event_envelopes (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        event_id varchar(180) NOT NULL,
        source_id uuid REFERENCES analytics_sources(id) ON DELETE SET NULL,
        stream_id uuid REFERENCES analytics_streams(id) ON DELETE SET NULL,
        schema_id uuid REFERENCES analytics_schemas(id) ON DELETE SET NULL,
        asset_id uuid REFERENCES assets(id) ON DELETE SET NULL,
        dedupe_key varchar(180) NOT NULL,
        occurred_at timestamptz NOT NULL DEFAULT now(),
        received_at timestamptz NOT NULL DEFAULT now(),
        consent_required boolean NOT NULL DEFAULT true,
        consent_granted boolean NOT NULL DEFAULT false,
        payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        normalized_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        status analytics_event_status_enum NOT NULL DEFAULT 'received',
        error_message text,
        processed_at timestamptz,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, event_id),
        UNIQUE (workspace_id, stream_id, dedupe_key)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_analytics_events_stream_status ON analytics_event_envelopes (workspace_id, stream_id, status, occurred_at)`);
    await queryRunner.query(`CREATE INDEX idx_analytics_events_asset ON analytics_event_envelopes (workspace_id, asset_id, occurred_at) WHERE asset_id IS NOT NULL`);
    await queryRunner.query(`
      CREATE TABLE analytics_ingestion_jobs (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        source_id uuid REFERENCES analytics_sources(id) ON DELETE SET NULL,
        stream_id uuid REFERENCES analytics_streams(id) ON DELETE SET NULL,
        idempotency_key varchar(180) NOT NULL,
        status analytics_ingestion_job_status_enum NOT NULL DEFAULT 'requested',
        requested_at timestamptz NOT NULL DEFAULT now(),
        started_at timestamptz,
        finished_at timestamptz,
        records_received integer NOT NULL DEFAULT 0,
        records_accepted integer NOT NULL DEFAULT 0,
        records_rejected integer NOT NULL DEFAULT 0,
        error_message text,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, idempotency_key)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE analytics_ingestion_errors (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        job_id uuid NOT NULL REFERENCES analytics_ingestion_jobs(id) ON DELETE CASCADE,
        event_key varchar(180) NOT NULL,
        message text NOT NULL,
        payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_analytics_ingestion_errors_job ON analytics_ingestion_errors (workspace_id, job_id, created_at)`);
    await queryRunner.query(`
      DO $$
      DECLARE t text;
      BEGIN
        FOREACH t IN ARRAY ARRAY['analytics_metric_definitions','analytics_sources','analytics_connections','analytics_streams','analytics_schemas','analytics_event_envelopes','analytics_ingestion_jobs','analytics_ingestion_errors'] LOOP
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
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_ingestion_errors`);
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_ingestion_jobs`);
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_event_envelopes`);
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_schemas`);
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_streams`);
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_connections`);
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_sources`);
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_metric_definitions`);
    await queryRunner.query(`DROP TYPE IF EXISTS analytics_ingestion_job_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS analytics_event_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS analytics_schema_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS analytics_stream_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS analytics_source_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS analytics_source_kind_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS analytics_metric_value_type_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS analytics_metric_status_enum`);
  }
}
