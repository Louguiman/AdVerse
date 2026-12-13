import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAgentApprovals1730000012000 implements MigrationInterface {
  name = 'CreateAgentApprovals1730000012000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE agent_approval_status_enum AS ENUM ('pending','approved','rejected','expired','cancelled')`);
    await queryRunner.query(`
      CREATE TABLE agent_approvals (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        run_id uuid NULL,
        tool_call_id uuid NULL,
        action_type varchar(120) NOT NULL,
        resource_type varchar(80) NOT NULL,
        resource_id varchar(120) NULL,
        status agent_approval_status_enum NOT NULL DEFAULT 'pending',
        risk_level varchar(20) NOT NULL DEFAULT 'high',
        payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        payload_hash varchar(64) NOT NULL,
        reason text NULL,
        decision_reason text NULL,
        requested_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        decided_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        expires_at timestamptz NULL,
        decided_at timestamptz NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL,
        CONSTRAINT fk_agent_approvals_run FOREIGN KEY (workspace_id, run_id) REFERENCES agent_runs(workspace_id, id) ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`ALTER TABLE agent_approvals ADD CONSTRAINT uq_agent_approvals_id_workspace UNIQUE (workspace_id, id)`);
    await queryRunner.query(`CREATE INDEX idx_agent_approvals_workspace_status ON agent_approvals (workspace_id, status, created_at DESC)`);
    await queryRunner.query(`CREATE INDEX idx_agent_approvals_workspace_action ON agent_approvals (workspace_id, action_type, resource_type, resource_id)`);

    await queryRunner.query(`
      CREATE TABLE agent_approval_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        approval_id uuid NOT NULL,
        event_type varchar(60) NOT NULL,
        actor_id uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_agent_approval_events_approval FOREIGN KEY (workspace_id, approval_id) REFERENCES agent_approvals(workspace_id, id) ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_agent_approval_events_workspace_approval ON agent_approval_events (workspace_id, approval_id, created_at ASC)`);

    for (const table of ['agent_approvals','agent_approval_events']) {
      await queryRunner.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
      await queryRunner.query(`ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`);
      await queryRunner.query(`DROP POLICY IF EXISTS ${table}_workspace_isolation ON ${table}`);
      await queryRunner.query(`
        CREATE POLICY ${table}_workspace_isolation ON ${table}
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
      `);
      await queryRunner.query(`DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
          EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO adverse_app';
        END IF;
      END $$;`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['agent_approval_events','agent_approvals']) {
      await queryRunner.query(`DROP POLICY IF EXISTS ${table}_workspace_isolation ON ${table}`);
      await queryRunner.query(`DROP TABLE IF EXISTS ${table}`);
    }
    await queryRunner.query(`DROP TYPE IF EXISTS agent_approval_status_enum`);
  }
}
