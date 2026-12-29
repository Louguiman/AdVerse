import { MigrationInterface, QueryRunner } from 'typeorm';

export class HardenOpportunityLifecycleScoring1730000032000 implements MigrationInterface {
  name = 'HardenOpportunityLifecycleScoring1730000032000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE opportunity_scoring_configs (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key varchar(60) NOT NULL DEFAULT 'default',
        version varchar(30) NOT NULL,
        weights jsonb NOT NULL,
        stale_total_penalty_points numeric(5,2) NOT NULL DEFAULT 5,
        stale_after_days integer NOT NULL DEFAULT 45,
        risk_low_threshold numeric(5,2) NOT NULL DEFAULT 70,
        risk_medium_threshold numeric(5,2) NOT NULL DEFAULT 50,
        is_active boolean NOT NULL DEFAULT true,
        created_by uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_opportunity_scoring_config_version UNIQUE (workspace_id, key, version),
        CONSTRAINT chk_opportunity_scoring_config_bounds CHECK (
          stale_total_penalty_points >= 0 AND stale_total_penalty_points <= 100
          AND stale_after_days BETWEEN 1 AND 365
          AND risk_low_threshold > risk_medium_threshold
          AND risk_low_threshold <= 100
          AND risk_medium_threshold >= 0
        )
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX uq_opportunity_scoring_config_active
        ON opportunity_scoring_configs (workspace_id, key)
        WHERE is_active = true
    `);
    await queryRunner.query(`
      CREATE INDEX idx_opportunity_scoring_configs_workspace
        ON opportunity_scoring_configs (workspace_id, key, is_active)
    `);
    await queryRunner.query(`ALTER TABLE opportunity_scoring_configs ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE opportunity_scoring_configs FORCE ROW LEVEL SECURITY`);
    await queryRunner.query(`
      CREATE POLICY tenant_isolation ON opportunity_scoring_configs
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
          GRANT SELECT, INSERT, UPDATE, DELETE ON opportunity_scoring_configs TO adverse_app;
        END IF;
      END
      $$
    `);

    await queryRunner.query(`
      ALTER TABLE launch_proposals
        ADD COLUMN IF NOT EXISTS approved_by uuid NULL,
        ADD COLUMN IF NOT EXISTS approved_at timestamptz NULL,
        ADD COLUMN IF NOT EXISTS launched_asset_id uuid NULL
    `);
    await queryRunner.query(`
      ALTER TABLE launch_proposals
        ADD CONSTRAINT chk_launch_proposals_status
        CHECK (status IN ('proposed', 'approved', 'rejected', 'launched')) NOT VALID
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE launch_proposals DROP CONSTRAINT IF EXISTS chk_launch_proposals_status`);
    await queryRunner.query(`
      ALTER TABLE launch_proposals
        DROP COLUMN IF EXISTS approved_by,
        DROP COLUMN IF EXISTS approved_at,
        DROP COLUMN IF EXISTS launched_asset_id
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS opportunity_scoring_configs`);
  }
}
