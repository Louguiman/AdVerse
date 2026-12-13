import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAgentRegistry1730000009000 implements MigrationInterface {
  name = 'CreateAgentRegistry1730000009000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS agent_definitions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key VARCHAR(80) NOT NULL,
        name VARCHAR(160) NOT NULL,
        description TEXT,
        category VARCHAR(80) DEFAULT 'general',
        status VARCHAR(20) NOT NULL DEFAULT 'draft',
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        current_version_id UUID,
        created_by UUID,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_definitions_workspace_key ON agent_definitions(workspace_id, key);
      CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_definitions_id_workspace ON agent_definitions(workspace_id, id);
      CREATE INDEX IF NOT EXISTS idx_agent_definitions_workspace_status ON agent_definitions(workspace_id, status);

      CREATE TABLE IF NOT EXISTS agent_versions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        agent_definition_id UUID NOT NULL,
        version INTEGER NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'draft',
        objective TEXT NOT NULL DEFAULT '',
        instructions TEXT NOT NULL DEFAULT '',
        model_policy_id UUID,
        config JSONB NOT NULL DEFAULT '{}'::jsonb,
        input_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
        output_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
        tool_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
        definition JSONB NOT NULL DEFAULT '{}'::jsonb,
        validation_errors JSONB,
        checksum VARCHAR(64),
        changelog TEXT,
        validated_at TIMESTAMPTZ,
        activated_at TIMESTAMPTZ,
        created_by UUID,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_versions_definition_version ON agent_versions(workspace_id, agent_definition_id, version);
      CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_versions_id_workspace ON agent_versions(workspace_id, id);
      CREATE INDEX IF NOT EXISTS idx_agent_versions_definition_status ON agent_versions(workspace_id, agent_definition_id, status);

      ALTER TABLE agent_versions
        ADD CONSTRAINT fk_agent_versions_definition
        FOREIGN KEY (workspace_id, agent_definition_id)
        REFERENCES agent_definitions(workspace_id, id) ON DELETE CASCADE;

      CREATE TABLE IF NOT EXISTS agent_prompts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        agent_version_id UUID NOT NULL,
        key VARCHAR(80) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'draft',
        content TEXT NOT NULL,
        variables JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_by UUID,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_prompts_version_key ON agent_prompts(workspace_id, agent_version_id, key);
      CREATE INDEX IF NOT EXISTS idx_agent_prompts_version ON agent_prompts(workspace_id, agent_version_id);

      ALTER TABLE agent_prompts
        ADD CONSTRAINT fk_agent_prompts_version
        FOREIGN KEY (workspace_id, agent_version_id)
        REFERENCES agent_versions(workspace_id, id) ON DELETE CASCADE;

      CREATE TABLE IF NOT EXISTS agent_tool_definitions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key VARCHAR(120) NOT NULL,
        name VARCHAR(160) NOT NULL,
        description TEXT,
        risk_level VARCHAR(20) NOT NULL DEFAULT 'medium',
        requires_approval BOOLEAN NOT NULL DEFAULT true,
        input_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
        config JSONB NOT NULL DEFAULT '{}'::jsonb,
        status VARCHAR(20) NOT NULL DEFAULT 'active',
        created_by UUID,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_tool_definitions_workspace_key ON agent_tool_definitions(workspace_id, key);
      CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_tool_definitions_id_workspace ON agent_tool_definitions(workspace_id, id);
      CREATE INDEX IF NOT EXISTS idx_agent_tool_definitions_workspace_status ON agent_tool_definitions(workspace_id, status);

      CREATE TABLE IF NOT EXISTS agent_model_policies (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key VARCHAR(80) NOT NULL,
        name VARCHAR(160) NOT NULL,
        description TEXT,
        provider VARCHAR(60) NOT NULL,
        model VARCHAR(120) NOT NULL,
        parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
        max_input_tokens INTEGER,
        max_output_tokens INTEGER,
        max_cost_per_run NUMERIC(18,6),
        currency_code CHAR(3) NOT NULL DEFAULT 'USD',
        status VARCHAR(20) NOT NULL DEFAULT 'active',
        created_by UUID,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_model_policies_workspace_key ON agent_model_policies(workspace_id, key);
      CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_model_policies_id_workspace ON agent_model_policies(workspace_id, id);
      CREATE INDEX IF NOT EXISTS idx_agent_model_policies_workspace_status ON agent_model_policies(workspace_id, status);

      CREATE TABLE IF NOT EXISTS agent_evaluations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        agent_definition_id UUID,
        agent_version_id UUID NOT NULL,
        dataset_key VARCHAR(120),
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        score NUMERIC(10,4),
        passed BOOLEAN,
        results JSONB NOT NULL DEFAULT '{}'::jsonb,
        error TEXT,
        started_at TIMESTAMPTZ,
        finished_at TIMESTAMPTZ,
        created_by UUID,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_agent_evaluations_version ON agent_evaluations(workspace_id, agent_version_id, created_at DESC);
    `);

    await queryRunner.query(`
      ALTER TABLE agent_definitions
        ADD COLUMN IF NOT EXISTS current_version_id UUID;
      ALTER TABLE agent_definitions
        ADD CONSTRAINT fk_agent_definitions_current_version
        FOREIGN KEY (current_version_id)
        REFERENCES agent_versions(id) ON DELETE SET NULL;

      ALTER TABLE agent_evaluations
        ADD COLUMN IF NOT EXISTS agent_definition_id UUID;
      ALTER TABLE agent_evaluations
        ADD CONSTRAINT fk_agent_evaluations_definition
        FOREIGN KEY (workspace_id, agent_definition_id)
        REFERENCES agent_definitions(workspace_id, id) ON DELETE SET NULL;
      ALTER TABLE agent_evaluations
        ADD CONSTRAINT fk_agent_evaluations_version
        FOREIGN KEY (workspace_id, agent_version_id)
        REFERENCES agent_versions(workspace_id, id) ON DELETE CASCADE;
    `);

    const tenantTables = ['agent_definitions','agent_versions','agent_prompts','agent_tool_definitions','agent_model_policies','agent_evaluations'];
    for (const table of tenantTables) {
      await queryRunner.query(`
        ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE ${table} FORCE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS ${table}_workspace_isolation ON ${table};
        CREATE POLICY ${table}_workspace_isolation ON ${table}
          USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
          WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const tenantTables = ['agent_evaluations','agent_model_policies','agent_tool_definitions','agent_prompts','agent_versions','agent_definitions'];
    for (const table of tenantTables) {
      await queryRunner.query(`DROP TABLE IF EXISTS ${table} CASCADE;`);
    }
  }
}
