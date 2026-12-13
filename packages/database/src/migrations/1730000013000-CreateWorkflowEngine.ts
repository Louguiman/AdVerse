import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateWorkflowEngine1730000013000 implements MigrationInterface {
  name = 'CreateWorkflowEngine1730000013000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE workflow_definitions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key varchar(120) NOT NULL,
        name varchar(160) NOT NULL,
        description text NULL,
        graph_key varchar(120) NOT NULL,
        status varchar(30) NOT NULL DEFAULT 'active',
        config jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL
      )
    `);
    await queryRunner.query(`ALTER TABLE workflow_definitions ADD CONSTRAINT uq_workflow_definitions_id_workspace UNIQUE (workspace_id, id)`);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_workflow_definitions_workspace_key ON workflow_definitions (workspace_id, key)`);

    await queryRunner.query(`
      CREATE TABLE workflow_runs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        definition_id uuid NOT NULL,
        status varchar(30) NOT NULL DEFAULT 'queued',
        current_node varchar(120) NULL,
        input jsonb NOT NULL DEFAULT '{}'::jsonb,
        output jsonb NULL,
        error text NULL,
        requested_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        started_at timestamptz NULL,
        finished_at timestamptz NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL,
        CONSTRAINT fk_workflow_runs_definition FOREIGN KEY (workspace_id, definition_id) REFERENCES workflow_definitions(workspace_id, id) ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`ALTER TABLE workflow_runs ADD CONSTRAINT uq_workflow_runs_id_workspace UNIQUE (workspace_id, id)`);
    await queryRunner.query(`CREATE INDEX idx_workflow_runs_workspace_status ON workflow_runs (workspace_id, status, created_at DESC)`);

    await queryRunner.query(`
      CREATE TABLE workflow_checkpoints (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        run_id uuid NOT NULL,
        sequence int NOT NULL,
        node_key varchar(120) NULL,
        state jsonb NOT NULL DEFAULT '{}'::jsonb,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL,
        CONSTRAINT fk_workflow_checkpoints_run FOREIGN KEY (workspace_id, run_id) REFERENCES workflow_runs(workspace_id, id) ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`ALTER TABLE workflow_checkpoints ADD CONSTRAINT uq_workflow_checkpoints_id_workspace UNIQUE (workspace_id, id)`);
    await queryRunner.query(`CREATE INDEX idx_workflow_checkpoints_run_seq ON workflow_checkpoints (workspace_id, run_id, sequence ASC)`);

    for (const table of ['workflow_definitions','workflow_runs','workflow_checkpoints']) {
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
    for (const table of ['workflow_checkpoints','workflow_runs','workflow_definitions']) {
      await queryRunner.query(`DROP POLICY IF EXISTS ${table}_workspace_isolation ON ${table}`);
      await queryRunner.query(`DROP TABLE IF EXISTS ${table}`);
    }
  }
}
