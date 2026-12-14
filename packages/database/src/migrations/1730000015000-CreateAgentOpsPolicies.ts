import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAgentOpsPolicies1730000015000 implements MigrationInterface {
  name = 'CreateAgentOpsPolicies1730000015000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE agent_ops_policies (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        runtime_enabled boolean NOT NULL DEFAULT true,
        workspace_kill_switch boolean NOT NULL DEFAULT false,
        agent_kill_switches jsonb NOT NULL DEFAULT '{}'::jsonb,
        provider_kill_switches jsonb NOT NULL DEFAULT '{}'::jsonb,
        daily_cost_limit_micros_usd numeric(20,0) NULL,
        provider_daily_cost_limits_micros_usd jsonb NOT NULL DEFAULT '{}'::jsonb,
        max_cost_per_run_micros_usd numeric(20,0) NULL,
        max_concurrent_runs int NULL,
        updated_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT chk_agent_ops_daily_budget CHECK (daily_cost_limit_micros_usd IS NULL OR daily_cost_limit_micros_usd >= 0),
        CONSTRAINT chk_agent_ops_run_budget CHECK (max_cost_per_run_micros_usd IS NULL OR max_cost_per_run_micros_usd >= 0),
        CONSTRAINT chk_agent_ops_concurrency CHECK (max_concurrent_runs IS NULL OR max_concurrent_runs > 0)
      )
    `);
    await queryRunner.query(`ALTER TABLE agent_ops_policies ADD CONSTRAINT uq_agent_ops_policies_workspace UNIQUE (workspace_id)`);
    await queryRunner.query(`ALTER TABLE agent_ops_policies ADD CONSTRAINT uq_agent_ops_policies_id_workspace UNIQUE (workspace_id, id)`);
    await queryRunner.query(`ALTER TABLE agent_ops_policies ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE agent_ops_policies FORCE ROW LEVEL SECURITY`);
    await queryRunner.query(`CREATE POLICY agent_ops_policies_workspace_isolation ON agent_ops_policies
      USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
      WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)`);
    await queryRunner.query(`DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
        EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON agent_ops_policies TO adverse_app';
      END IF;
    END $$;`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP POLICY IF EXISTS agent_ops_policies_workspace_isolation ON agent_ops_policies`);
    await queryRunner.query(`DROP TABLE IF EXISTS agent_ops_policies`);
  }
}
