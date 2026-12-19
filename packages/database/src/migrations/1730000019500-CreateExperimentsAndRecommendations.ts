import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateExperimentsAndRecommendations1730000019500 implements MigrationInterface {
  name = 'CreateExperimentsAndRecommendations1730000019500';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE experiment_status_enum AS ENUM ('draft','running','paused','completed','cancelled'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE experiment_event_type_enum AS ENUM ('exposure','conversion','guardrail'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE recommendation_status_enum AS ENUM ('proposed','approved','rejected','executed','dismissed'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE recommendation_action_type_enum AS ENUM ('content_update','refresh_trigger','channel_allocation','pricing_update','custom'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE recommendation_execution_status_enum AS ENUM ('pending','running','succeeded','failed'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE recommendation_approval_decision_enum AS ENUM ('approve','reject'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`
      CREATE TABLE analytics_experiments (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key varchar(80) NOT NULL,
        name varchar(160) NOT NULL,
        hypothesis text NOT NULL,
        status experiment_status_enum NOT NULL DEFAULT 'draft',
        primary_metric varchar(80) NOT NULL,
        guardrails jsonb NOT NULL DEFAULT '[]'::jsonb,
        sample_size integer NOT NULL DEFAULT 100,
        traffic_split numeric(5,4) NOT NULL DEFAULT 0.5000,
        started_at timestamptz,
        ended_at timestamptz,
        created_by uuid,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, key)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE analytics_experiment_variants (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        experiment_id uuid NOT NULL REFERENCES analytics_experiments(id) ON DELETE CASCADE,
        key varchar(80) NOT NULL,
        name varchar(160) NOT NULL,
        is_control boolean NOT NULL DEFAULT false,
        allocation numeric(5,4) NOT NULL DEFAULT 0.5000,
        status experiment_status_enum NOT NULL DEFAULT 'draft',
        config jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (experiment_id, key)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE analytics_experiment_events (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        experiment_id uuid NOT NULL REFERENCES analytics_experiments(id) ON DELETE CASCADE,
        variant_id uuid NOT NULL REFERENCES analytics_experiment_variants(id) ON DELETE CASCADE,
        asset_id uuid REFERENCES assets(id) ON DELETE CASCADE,
        subject_key varchar(180) NOT NULL,
        event_type experiment_event_type_enum NOT NULL,
        metric_value numeric(24,6),
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        occurred_at timestamptz NOT NULL DEFAULT now(),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (experiment_id, variant_id, subject_key, event_type)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_analytics_experiment_events_window ON analytics_experiment_events (workspace_id, experiment_id, event_type, occurred_at)`);
    await queryRunner.query(`
      CREATE TABLE analytics_recommendations (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key varchar(180) NOT NULL,
        asset_id uuid REFERENCES assets(id) ON DELETE CASCADE,
        insight_id uuid REFERENCES analytics_insights(id) ON DELETE SET NULL,
        action_type recommendation_action_type_enum NOT NULL,
        title varchar(160) NOT NULL,
        rationale text NOT NULL,
        evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
        projected_impact jsonb NOT NULL DEFAULT '{}'::jsonb,
        confidence numeric(5,4) NOT NULL DEFAULT 0,
        status recommendation_status_enum NOT NULL DEFAULT 'proposed',
        proposed_by uuid,
        approved_by uuid,
        approved_at timestamptz,
        rejected_at timestamptz,
        execution_status recommendation_execution_status_enum NOT NULL DEFAULT 'pending',
        executed_at timestamptz,
        outcome jsonb NOT NULL DEFAULT '{}'::jsonb,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, key)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_analytics_recommendations_status ON analytics_recommendations (workspace_id, status, execution_status, created_at DESC)`);
    await queryRunner.query(`
      CREATE TABLE analytics_recommendation_approvals (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        recommendation_id uuid NOT NULL REFERENCES analytics_recommendations(id) ON DELETE CASCADE,
        decision recommendation_approval_decision_enum NOT NULL,
        actor_id uuid NOT NULL,
        note text,
        decided_at timestamptz NOT NULL DEFAULT now(),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE TABLE analytics_recommendation_executions (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        recommendation_id uuid NOT NULL REFERENCES analytics_recommendations(id) ON DELETE CASCADE,
        idempotency_key varchar(180) NOT NULL,
        status recommendation_execution_status_enum NOT NULL DEFAULT 'pending',
        requested_by uuid,
        payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        outcome jsonb NOT NULL DEFAULT '{}'::jsonb,
        error_message text,
        requested_at timestamptz NOT NULL DEFAULT now(),
        started_at timestamptz,
        finished_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, idempotency_key)
      )
    `);
    await queryRunner.query(`
      DO $$
      DECLARE t text;
      BEGIN
        FOREACH t IN ARRAY ARRAY['analytics_experiments','analytics_experiment_variants','analytics_experiment_events','analytics_recommendations','analytics_recommendation_approvals','analytics_recommendation_executions'] LOOP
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
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_recommendation_executions`);
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_recommendation_approvals`);
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_recommendations`);
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_experiment_events`);
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_experiment_variants`);
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_experiments`);
    await queryRunner.query(`DROP TYPE IF EXISTS recommendation_approval_decision_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS recommendation_execution_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS recommendation_action_type_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS recommendation_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS experiment_event_type_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS experiment_status_enum`);
  }
}
