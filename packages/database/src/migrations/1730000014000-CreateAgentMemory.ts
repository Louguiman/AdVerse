import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAgentMemory1730000014000 implements MigrationInterface {
  name = 'CreateAgentMemory1730000014000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS vector`);

    await queryRunner.query(`
      CREATE TABLE agent_memory_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key varchar(160) NOT NULL,
        kind varchar(30) NOT NULL DEFAULT 'fact',
        content text NOT NULL,
        sensitivity varchar(30) NOT NULL DEFAULT 'internal',
        asset_type varchar(40) NULL,
        asset_id uuid NULL,
        confidence numeric(6,5) NOT NULL DEFAULT '0.50000',
        freshness_at timestamptz NULL,
        expires_at timestamptz NULL,
        status varchar(30) NOT NULL DEFAULT 'active',
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        provenance jsonb NOT NULL DEFAULT '{}'::jsonb,
        content_hash varchar(64) NOT NULL,
        created_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL,
        CONSTRAINT chk_agent_memory_item_kind CHECK (kind IN ('fact','evidence','instruction')),
        CONSTRAINT chk_agent_memory_item_sensitivity CHECK (sensitivity IN ('public','internal','confidential','restricted')),
        CONSTRAINT chk_agent_memory_item_status CHECK (status IN ('active','archived','superseded')),
        CONSTRAINT chk_agent_memory_item_confidence CHECK (confidence >= 0 AND confidence <= 1)
      )
    `);
    await queryRunner.query(`ALTER TABLE agent_memory_items ADD CONSTRAINT uq_agent_memory_items_id_workspace UNIQUE (workspace_id, id)`);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_agent_memory_items_workspace_key ON agent_memory_items (workspace_id, key, COALESCE(asset_id, '00000000-0000-0000-0000-000000000000'::uuid))`);
    await queryRunner.query(`CREATE INDEX idx_agent_memory_items_workspace_status ON agent_memory_items (workspace_id, status, created_at DESC)`);
    await queryRunner.query(`CREATE INDEX idx_agent_memory_items_asset ON agent_memory_items (workspace_id, asset_type, asset_id)`);

    await queryRunner.query(`
      CREATE TABLE agent_memory_versions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        item_id uuid NOT NULL,
        version int NOT NULL,
        kind varchar(30) NOT NULL,
        content text NOT NULL,
        content_hash varchar(64) NOT NULL,
        sensitivity varchar(30) NOT NULL,
        confidence numeric(6,5) NOT NULL DEFAULT '0.50000',
        freshness_at timestamptz NULL,
        expires_at timestamptz NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        provenance jsonb NOT NULL DEFAULT '{}'::jsonb,
        changed_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL,
        CONSTRAINT fk_agent_memory_versions_item FOREIGN KEY (workspace_id, item_id) REFERENCES agent_memory_items(workspace_id, id) ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`ALTER TABLE agent_memory_versions ADD CONSTRAINT uq_agent_memory_versions_id_workspace UNIQUE (workspace_id, id)`);
    await queryRunner.query(`ALTER TABLE agent_memory_versions ADD CONSTRAINT uq_agent_memory_versions_item_version UNIQUE (workspace_id, item_id, version)`);

    await queryRunner.query(`
      CREATE TABLE agent_memory_embeddings (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        item_id uuid NOT NULL,
        version int NOT NULL,
        model varchar(80) NOT NULL,
        dimensions int NOT NULL,
        embedding vector(1536) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL,
        CONSTRAINT fk_agent_memory_embeddings_item FOREIGN KEY (workspace_id, item_id) REFERENCES agent_memory_items(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT fk_agent_memory_embeddings_version FOREIGN KEY (workspace_id, item_id, version) REFERENCES agent_memory_versions(workspace_id, item_id, version) ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`ALTER TABLE agent_memory_embeddings ADD CONSTRAINT uq_agent_memory_embeddings_id_workspace UNIQUE (workspace_id, id)`);
    await queryRunner.query(`ALTER TABLE agent_memory_embeddings ADD CONSTRAINT uq_agent_memory_embeddings_item_version_model UNIQUE (workspace_id, item_id, version, model)`);
    await queryRunner.query(`CREATE INDEX idx_agent_memory_embeddings_item ON agent_memory_embeddings (workspace_id, item_id, version)`);

    await queryRunner.query(`
      CREATE TABLE agent_memory_sources (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        item_id uuid NOT NULL,
        source_type varchar(60) NOT NULL,
        source_id varchar(120) NULL,
        uri text NULL,
        label varchar(160) NULL,
        content_hash varchar(64) NOT NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL,
        CONSTRAINT fk_agent_memory_sources_item FOREIGN KEY (workspace_id, item_id) REFERENCES agent_memory_items(workspace_id, id) ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`ALTER TABLE agent_memory_sources ADD CONSTRAINT uq_agent_memory_sources_id_workspace UNIQUE (workspace_id, id)`);
    await queryRunner.query(`CREATE INDEX idx_agent_memory_sources_item ON agent_memory_sources (workspace_id, item_id)`);

    await queryRunner.query(`
      CREATE TABLE agent_memory_access_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        item_id uuid NULL,
        actor_id uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        agent_id uuid NULL,
        run_id uuid NULL,
        action varchar(60) NOT NULL,
        decision varchar(30) NOT NULL,
        reason varchar(160) NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT chk_agent_memory_access_decision CHECK (decision IN ('allowed','denied'))
      )
    `);
    await queryRunner.query(`ALTER TABLE agent_memory_access_logs ADD CONSTRAINT uq_agent_memory_access_logs_id_workspace UNIQUE (workspace_id, id)`);
    await queryRunner.query(`CREATE INDEX idx_agent_memory_access_workspace_created ON agent_memory_access_logs (workspace_id, created_at DESC)`);
    await queryRunner.query(`CREATE INDEX idx_agent_memory_access_item ON agent_memory_access_logs (workspace_id, item_id)`);

    for (const table of [
      'agent_memory_items',
      'agent_memory_versions',
      'agent_memory_embeddings',
      'agent_memory_sources',
      'agent_memory_access_logs',
    ]) {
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
    for (const table of [
      'agent_memory_access_logs',
      'agent_memory_sources',
      'agent_memory_embeddings',
      'agent_memory_versions',
      'agent_memory_items',
    ]) {
      await queryRunner.query(`DROP POLICY IF EXISTS ${table}_workspace_isolation ON ${table}`);
      await queryRunner.query(`DROP TABLE IF EXISTS ${table}`);
    }
  }
}
