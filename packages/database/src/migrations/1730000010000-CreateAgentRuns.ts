import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAgentRuns1730000010000 implements MigrationInterface {
  name = 'CreateAgentRuns1730000010000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE agent_run_status_enum AS ENUM ('queued','running','succeeded','failed','cancelled','awaiting_approval')`);
    await queryRunner.query(`CREATE TYPE agent_run_step_status_enum AS ENUM ('queued','running','succeeded','failed','skipped')`);
    await queryRunner.query(`CREATE TYPE agent_message_role_enum AS ENUM ('system','user','assistant','tool')`);

    await queryRunner.query(`
      CREATE TABLE agent_runs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        agent_definition_id uuid NULL REFERENCES agent_definitions(id) ON DELETE SET NULL,
        agent_version_id uuid NOT NULL REFERENCES agent_versions(id) ON DELETE RESTRICT,
        status agent_run_status_enum NOT NULL DEFAULT 'queued',
        trigger varchar(64) NOT NULL DEFAULT 'manual',
        goal varchar(80) NULL,
        input jsonb NOT NULL DEFAULT '{}'::jsonb,
        output jsonb NULL,
        error text NULL,
        idempotency_key varchar(180) NULL,
        requested_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        started_at timestamptz NULL,
        finished_at timestamptz NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL
      )
    `);
    await queryRunner.query(`ALTER TABLE agent_runs ADD CONSTRAINT uq_agent_runs_id_workspace UNIQUE (workspace_id, id)`);
    await queryRunner.query(`CREATE INDEX idx_agent_runs_workspace_status ON agent_runs (workspace_id, status)`);
    await queryRunner.query(`CREATE INDEX idx_agent_runs_workspace_agent ON agent_runs (workspace_id, agent_definition_id)`);
    await queryRunner.query(`CREATE INDEX idx_agent_runs_workspace_version ON agent_runs (workspace_id, agent_version_id)`);
    await queryRunner.query(`CREATE UNIQUE INDEX idx_agent_runs_workspace_idempotency ON agent_runs (workspace_id, idempotency_key) WHERE idempotency_key IS NOT NULL`);

    await queryRunner.query(`
      CREATE TABLE agent_run_steps (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        run_id uuid NOT NULL,
        step_index int NOT NULL,
        type varchar(80) NOT NULL,
        name varchar(160) NULL,
        status agent_run_step_status_enum NOT NULL DEFAULT 'queued',
        input jsonb NULL,
        output jsonb NULL,
        error text NULL,
        started_at timestamptz NULL,
        finished_at timestamptz NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL,
        CONSTRAINT fk_agent_run_steps_run FOREIGN KEY (workspace_id, run_id) REFERENCES agent_runs(workspace_id, id) ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`ALTER TABLE agent_run_steps ADD CONSTRAINT uq_agent_run_steps_id_workspace UNIQUE (workspace_id, id)`);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_agent_run_steps_run_step ON agent_run_steps (workspace_id, run_id, step_index)`);

    await queryRunner.query(`
      CREATE TABLE agent_run_messages (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        run_id uuid NOT NULL,
        step_id uuid NULL,
        sequence int NOT NULL,
        role agent_message_role_enum NOT NULL,
        content text NULL,
        payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL,
        CONSTRAINT fk_agent_run_messages_run FOREIGN KEY (workspace_id, run_id) REFERENCES agent_runs(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT fk_agent_run_messages_step FOREIGN KEY (workspace_id, step_id) REFERENCES agent_run_steps(workspace_id, id) ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`ALTER TABLE agent_run_messages ADD CONSTRAINT uq_agent_run_messages_id_workspace UNIQUE (workspace_id, id)`);
    await queryRunner.query(`CREATE INDEX idx_agent_run_messages_run_seq ON agent_run_messages (workspace_id, run_id, sequence)`);

    await queryRunner.query(`
      CREATE TABLE agent_run_evidence (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        run_id uuid NOT NULL,
        step_id uuid NULL,
        evidence_type varchar(80) NOT NULL,
        ref_type varchar(80) NULL,
        ref_id uuid NULL,
        payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL,
        CONSTRAINT fk_agent_run_evidence_run FOREIGN KEY (workspace_id, run_id) REFERENCES agent_runs(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT fk_agent_run_evidence_step FOREIGN KEY (workspace_id, step_id) REFERENCES agent_run_steps(workspace_id, id) ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`ALTER TABLE agent_run_evidence ADD CONSTRAINT uq_agent_run_evidence_id_workspace UNIQUE (workspace_id, id)`);
    await queryRunner.query(`CREATE INDEX idx_agent_run_evidence_run ON agent_run_evidence (workspace_id, run_id)`);

    await queryRunner.query(`
      CREATE TABLE agent_run_usage (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        run_id uuid NOT NULL,
        step_id uuid NULL,
        provider varchar(40) NOT NULL,
        model varchar(160) NULL,
        input_tokens int NOT NULL DEFAULT 0,
        output_tokens int NOT NULL DEFAULT 0,
        cost_micros_usd bigint NOT NULL DEFAULT 0,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL,
        CONSTRAINT fk_agent_run_usage_run FOREIGN KEY (workspace_id, run_id) REFERENCES agent_runs(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT fk_agent_run_usage_step FOREIGN KEY (workspace_id, step_id) REFERENCES agent_run_steps(workspace_id, id) ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`ALTER TABLE agent_run_usage ADD CONSTRAINT uq_agent_run_usage_id_workspace UNIQUE (workspace_id, id)`);
    await queryRunner.query(`CREATE INDEX idx_agent_run_usage_run ON agent_run_usage (workspace_id, run_id)`);

    for (const table of ['agent_runs','agent_run_steps','agent_run_messages','agent_run_evidence','agent_run_usage']) {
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
    for (const table of ['agent_run_usage','agent_run_evidence','agent_run_messages','agent_run_steps','agent_runs']) {
      await queryRunner.query(`DROP POLICY IF EXISTS ${table}_workspace_isolation ON ${table}`);
      await queryRunner.query(`DROP TABLE IF EXISTS ${table}`);
    }
    await queryRunner.query(`DROP TYPE IF EXISTS agent_message_role_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS agent_run_step_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS agent_run_status_enum`);
  }
}
