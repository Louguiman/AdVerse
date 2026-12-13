import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAgentRegistry1730000009000 implements MigrationInterface {
  name = 'CreateAgentRegistry1730000009000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN CREATE TYPE agent_definition_status AS ENUM ('draft','active','deprecated','archived'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE agent_version_status AS ENUM ('draft','validated','active','deprecated'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE agent_prompt_status AS ENUM ('draft','active','archived'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE agent_tool_risk_level AS ENUM ('low','medium','high','critical'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE agent_resource_status AS ENUM ('active','disabled','archived'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE agent_evaluation_status AS ENUM ('pending','running','passed','failed','error'); EXCEPTION WHEN duplicate_object THEN null; END $$;

      CREATE TABLE IF NOT EXISTS agent_definitions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key VARCHAR(80) NOT NULL,
        name VARCHAR(160) NOT NULL,
        description TEXT,
        category VARCHAR(80),
        status agent_definition_status NOT NULL DEFAULT 'draft',
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_agent_definitions_workspace_key UNIQUE(workspace_id, key),
        CONSTRAINT uq_agent_definitions_id_workspace UNIQUE(workspace_id, id)
      );
      CREATE INDEX IF NOT EXISTS idx_agent_definitions_workspace_status ON agent_definitions(workspace_id, status);

      CREATE TABLE IF NOT EXISTS agent_model_policies (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key VARCHAR(80) NOT NULL,
        name VARCHAR(160) NOT NULL,
        provider VARCHAR(60) NOT NULL,
        model VARCHAR(120) NOT NULL,
        parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
        max_input_tokens INTEGER,
        max_output_tokens INTEGER,
        max_cost_per_run NUMERIC(18,6),
        currency_code CHAR(3) NOT NULL DEFAULT 'USD',
        status agent_resource_status NOT NULL DEFAULT 'active',
        created_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_agent_model_policies_workspace_key UNIQUE(workspace_id, key),
        CONSTRAINT uq_agent_model_policies_id_workspace UNIQUE(workspace_id, id)
      );

      CREATE TABLE IF NOT EXISTS agent_versions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        agent_definition_id UUID NOT NULL,
        version INTEGER NOT NULL,
        status agent_version_status NOT NULL DEFAULT 'draft',
        model_policy_id UUID,
        config JSONB NOT NULL DEFAULT '{}'::jsonb,
        changelog TEXT,
        validated_at TIMESTAMPTZ,
        activated_at TIMESTAMPTZ,
        created_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_agent_versions_definition_version UNIQUE(workspace_id, agent_definition_id, version),
        CONSTRAINT uq_agent_versions_id_workspace UNIQUE(workspace_id, id),
        CONSTRAINT fk_agent_versions_definition FOREIGN KEY (workspace_id, agent_definition_id)
          REFERENCES agent_definitions(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT fk_agent_versions_model_policy FOREIGN KEY (workspace_id, model_policy_id)
          REFERENCES agent_model_policies(workspace_id, id) ON DELETE RESTRICT
      );
      CREATE INDEX IF NOT EXISTS idx_agent_versions_definition_status ON agent_versions(workspace_id, agent_definition_id, status);
      CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_versions_one_active
        ON agent_versions(workspace_id, agent_definition_id) WHERE status = 'active';

      CREATE TABLE IF NOT EXISTS agent_prompts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        agent_version_id UUID NOT NULL,
        key VARCHAR(80) NOT NULL,
        status agent_prompt_status NOT NULL DEFAULT 'draft',
        content TEXT NOT NULL,
        variables JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_agent_prompts_version_key UNIQUE(workspace_id, agent_version_id, key),
        CONSTRAINT fk_agent_prompts_version FOREIGN KEY (workspace_id, agent_version_id)
          REFERENCES agent_versions(workspace_id, id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_agent_prompts_version ON agent_prompts(workspace_id, agent_version_id);

      CREATE TABLE IF NOT EXISTS agent_tool_definitions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key VARCHAR(120) NOT NULL,
        name VARCHAR(160) NOT NULL,
        description TEXT,
        risk_level agent_tool_risk_level NOT NULL DEFAULT 'medium',
        requires_approval BOOLEAN NOT NULL DEFAULT true,
        input_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
        config JSONB NOT NULL DEFAULT '{}'::jsonb,
        status agent_resource_status NOT NULL DEFAULT 'active',
        created_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_agent_tool_definitions_workspace_key UNIQUE(workspace_id, key),
        CONSTRAINT uq_agent_tool_definitions_id_workspace UNIQUE(workspace_id, id)
      );
      CREATE INDEX IF NOT EXISTS idx_agent_tool_definitions_workspace_status ON agent_tool_definitions(workspace_id, status);

      CREATE TABLE IF NOT EXISTS agent_evaluations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        agent_version_id UUID NOT NULL,
        dataset_key VARCHAR(120),
        status agent_evaluation_status NOT NULL DEFAULT 'pending',
        score NUMERIC(10,4),
        passed BOOLEAN,
        results JSONB NOT NULL DEFAULT '{}'::jsonb,
        error TEXT,
        started_at TIMESTAMPTZ,
        finished_at TIMESTAMPTZ,
        created_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_agent_evaluations_version FOREIGN KEY (workspace_id, agent_version_id)
          REFERENCES agent_versions(workspace_id, id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_agent_evaluations_version ON agent_evaluations(workspace_id, agent_version_id, created_at DESC);

      ALTER TABLE agent_definitions ENABLE ROW LEVEL SECURITY; ALTER TABLE agent_definitions FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS agent_definitions_workspace_isolation ON agent_definitions;
      CREATE POLICY agent_definitions_workspace_isolation ON agent_definitions
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);

      ALTER TABLE agent_model_policies ENABLE ROW LEVEL SECURITY; ALTER TABLE agent_model_policies FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS agent_model_policies_workspace_isolation ON agent_model_policies;
      CREATE POLICY agent_model_policies_workspace_isolation ON agent_model_policies
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);

      ALTER TABLE agent_versions ENABLE ROW LEVEL SECURITY; ALTER TABLE agent_versions FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS agent_versions_workspace_isolation ON agent_versions;
      CREATE POLICY agent_versions_workspace_isolation ON agent_versions
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);

      ALTER TABLE agent_prompts ENABLE ROW LEVEL SECURITY; ALTER TABLE agent_prompts FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS agent_prompts_workspace_isolation ON agent_prompts;
      CREATE POLICY agent_prompts_workspace_isolation ON agent_prompts
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);

      ALTER TABLE agent_tool_definitions ENABLE ROW LEVEL SECURITY; ALTER TABLE agent_tool_definitions FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS agent_tool_definitions_workspace_isolation ON agent_tool_definitions;
      CREATE POLICY agent_tool_definitions_workspace_isolation ON agent_tool_definitions
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);

      ALTER TABLE agent_evaluations ENABLE ROW LEVEL SECURITY; ALTER TABLE agent_evaluations FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS agent_evaluations_workspace_isolation ON agent_evaluations;
      CREATE POLICY agent_evaluations_workspace_isolation ON agent_evaluations
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS agent_evaluations CASCADE;
      DROP TABLE IF EXISTS agent_prompts CASCADE;
      DROP TABLE IF EXISTS agent_versions CASCADE;
      DROP TABLE IF EXISTS agent_tool_definitions CASCADE;
      DROP TABLE IF EXISTS agent_model_policies CASCADE;
      DROP TABLE IF EXISTS agent_definitions CASCADE;
      DROP TYPE IF EXISTS agent_evaluation_status;
      DROP TYPE IF EXISTS agent_resource_status;
      DROP TYPE IF EXISTS agent_tool_risk_level;
      DROP TYPE IF EXISTS agent_prompt_status;
      DROP TYPE IF EXISTS agent_version_status;
      DROP TYPE IF EXISTS agent_definition_status;
    `);
  }
}
