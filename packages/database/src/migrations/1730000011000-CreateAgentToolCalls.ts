import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAgentToolCalls1730000011000 implements MigrationInterface {
  name = 'CreateAgentToolCalls1730000011000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE agent_tool_calls (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        run_id uuid NULL,
        step_id uuid NULL,
        tool_definition_id uuid NULL,
        tool_key varchar(120) NOT NULL,
        status varchar(30) NOT NULL DEFAULT 'requested',
        idempotency_key varchar(180) NOT NULL,
        input_redacted jsonb NOT NULL DEFAULT '{}'::jsonb,
        output_redacted jsonb NULL,
        error_code varchar(120) NULL,
        error_message text NULL,
        requested_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        approved_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        started_at timestamptz NULL,
        finished_at timestamptz NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL,
        CONSTRAINT fk_agent_tool_calls_run FOREIGN KEY (workspace_id, run_id) REFERENCES agent_runs(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT fk_agent_tool_calls_step FOREIGN KEY (workspace_id, step_id) REFERENCES agent_run_steps(workspace_id, id) ON DELETE SET NULL,
        CONSTRAINT fk_agent_tool_calls_tool FOREIGN KEY (workspace_id, tool_definition_id) REFERENCES agent_tool_definitions(workspace_id, id) ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`ALTER TABLE agent_tool_calls ADD CONSTRAINT uq_agent_tool_calls_id_workspace UNIQUE (workspace_id, id)`);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_agent_tool_calls_workspace_idempotency ON agent_tool_calls (workspace_id, idempotency_key)`);
    await queryRunner.query(`CREATE INDEX idx_agent_tool_calls_workspace_run ON agent_tool_calls (workspace_id, run_id)`);
    await queryRunner.query(`CREATE INDEX idx_agent_tool_calls_workspace_status ON agent_tool_calls (workspace_id, status, created_at DESC)`);

    await queryRunner.query(`ALTER TABLE agent_tool_calls ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE agent_tool_calls FORCE ROW LEVEL SECURITY`);
    await queryRunner.query(`DROP POLICY IF EXISTS agent_tool_calls_workspace_isolation ON agent_tool_calls`);
    await queryRunner.query(`
      CREATE POLICY agent_tool_calls_workspace_isolation ON agent_tool_calls
      USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
      WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
    `);
    await queryRunner.query(`DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
          EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON agent_tool_calls TO adverse_app';
        END IF;
      END $$;`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP POLICY IF EXISTS agent_tool_calls_workspace_isolation ON agent_tool_calls`);
    await queryRunner.query(`DROP TABLE IF EXISTS agent_tool_calls`);
  }
}
