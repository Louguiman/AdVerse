import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAdverseFoundation1730000000000 implements MigrationInterface {
  name = 'CreateAdverseFoundation1730000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto`);

    await queryRunner.query(`
      DO $$ BEGIN CREATE TYPE user_status AS ENUM ('active','invited','suspended','deleted'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE workspace_status AS ENUM ('active','suspended','archived'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE workspace_type AS ENUM ('internal','client'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE member_status AS ENUM ('active','invited','suspended'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE portfolio_status AS ENUM ('active','archived'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE asset_type AS ENUM ('blog','magazine','directory','tool','portal','marketplace','knowledge_base'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE asset_status AS ENUM ('draft','configuring','active','paused','archived'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE domain_type AS ENUM ('primary','redirect','alias'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE verification_status AS ENUM ('pending','verified','failed'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE ssl_status AS ENUM ('pending','active','failed','expired'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE deployment_environment AS ENUM ('preview','staging','production'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE deployment_status AS ENUM ('queued','building','deploying','succeeded','failed','cancelled'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE integration_status AS ENUM ('pending','connected','error','disconnected'); EXCEPTION WHEN duplicate_object THEN null; END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email VARCHAR(320) NOT NULL,
        full_name VARCHAR(160) NOT NULL,
        status user_status NOT NULL DEFAULT 'invited',
        email_verified_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX uq_users_email ON users (LOWER(email));

      CREATE TABLE auth_identities (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        provider VARCHAR(40) NOT NULL,
        provider_subject VARCHAR(255) NOT NULL,
        password_hash TEXT,
        last_authenticated_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_auth_identity_provider_subject UNIQUE(provider, provider_subject)
      );
      CREATE INDEX idx_auth_identities_user ON auth_identities(user_id);

      CREATE TABLE auth_sessions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash VARCHAR(255) NOT NULL UNIQUE,
        expires_at TIMESTAMPTZ NOT NULL,
        revoked_at TIMESTAMPTZ,
        ip_address INET,
        user_agent TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_auth_sessions_user ON auth_sessions(user_id);
      CREATE INDEX idx_auth_sessions_expiry ON auth_sessions(expires_at) WHERE revoked_at IS NULL;

      CREATE TABLE workspaces (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name VARCHAR(120) NOT NULL,
        slug VARCHAR(100) NOT NULL UNIQUE,
        type workspace_type NOT NULL,
        status workspace_status NOT NULL DEFAULT 'active',
        settings JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE workspace_roles (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key VARCHAR(60) NOT NULL,
        name VARCHAR(100) NOT NULL,
        permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
        is_system BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_workspace_roles_key UNIQUE(workspace_id, key),
        CONSTRAINT uq_workspace_roles_id_workspace UNIQUE(workspace_id, id)
      );

      CREATE TABLE workspace_members (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role_id UUID NOT NULL,
        status member_status NOT NULL DEFAULT 'active',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_workspace_member_user UNIQUE(workspace_id, user_id),
        CONSTRAINT uq_workspace_member_id_workspace UNIQUE(workspace_id, id),
        CONSTRAINT fk_member_role_same_workspace FOREIGN KEY(workspace_id, role_id)
          REFERENCES workspace_roles(workspace_id, id) ON DELETE RESTRICT
      );
      CREATE INDEX idx_workspace_members_user ON workspace_members(user_id);

      CREATE TABLE portfolios (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        name VARCHAR(140) NOT NULL,
        slug VARCHAR(120) NOT NULL,
        description TEXT,
        status portfolio_status NOT NULL DEFAULT 'active',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_portfolio_workspace_slug UNIQUE(workspace_id, slug),
        CONSTRAINT uq_portfolio_id_workspace UNIQUE(workspace_id, id)
      );

      CREATE TABLE assets (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL,
        portfolio_id UUID NOT NULL,
        name VARCHAR(160) NOT NULL,
        slug VARCHAR(140) NOT NULL,
        type asset_type NOT NULL,
        status asset_status NOT NULL DEFAULT 'draft',
        primary_locale VARCHAR(12) NOT NULL DEFAULT 'en',
        target_markets JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_asset_portfolio_same_workspace FOREIGN KEY(workspace_id, portfolio_id)
          REFERENCES portfolios(workspace_id, id) ON DELETE RESTRICT,
        CONSTRAINT uq_asset_workspace_id UNIQUE(workspace_id, id),
        CONSTRAINT uq_asset_portfolio_slug UNIQUE(workspace_id, portfolio_id, slug)
      );
      CREATE INDEX idx_assets_workspace_status ON assets(workspace_id, status);

      CREATE TABLE domains (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL,
        asset_id UUID NOT NULL,
        hostname VARCHAR(253) NOT NULL,
        domain_type domain_type NOT NULL,
        is_primary BOOLEAN NOT NULL DEFAULT false,
        verification_status verification_status NOT NULL DEFAULT 'pending',
        ssl_status ssl_status NOT NULL DEFAULT 'pending',
        verified_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_domain_asset_same_workspace FOREIGN KEY(workspace_id, asset_id)
          REFERENCES assets(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT uq_domains_hostname UNIQUE(hostname)
      );
      CREATE INDEX idx_domains_asset ON domains(workspace_id, asset_id);
      CREATE UNIQUE INDEX uq_domain_primary_per_asset ON domains(workspace_id, asset_id) WHERE is_primary = true;

      CREATE TABLE asset_configs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL,
        asset_id UUID NOT NULL,
        version INTEGER NOT NULL CHECK(version > 0),
        config JSONB NOT NULL,
        created_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_config_asset_same_workspace FOREIGN KEY(workspace_id, asset_id)
          REFERENCES assets(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT uq_asset_config_version UNIQUE(asset_id, version)
      );

      CREATE TABLE deployments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL,
        asset_id UUID NOT NULL,
        environment deployment_environment NOT NULL,
        version VARCHAR(80) NOT NULL,
        status deployment_status NOT NULL DEFAULT 'queued',
        deployment_url TEXT,
        deployed_at TIMESTAMPTZ,
        error_message TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_deployment_asset_same_workspace FOREIGN KEY(workspace_id, asset_id)
          REFERENCES assets(workspace_id, id) ON DELETE CASCADE
      );
      CREATE INDEX idx_deployments_asset_created ON deployments(workspace_id, asset_id, created_at DESC);
      CREATE INDEX idx_deployments_status ON deployments(status);

      CREATE TABLE integrations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        provider VARCHAR(80) NOT NULL,
        category VARCHAR(60) NOT NULL,
        status integration_status NOT NULL DEFAULT 'pending',
        external_account_id VARCHAR(255),
        secret_reference TEXT,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX uq_integration_external_account
        ON integrations(workspace_id, provider, external_account_id) WHERE external_account_id IS NOT NULL;

      CREATE TABLE audit_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID REFERENCES workspaces(id) ON DELETE SET NULL,
        actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
        action VARCHAR(120) NOT NULL,
        resource_type VARCHAR(80) NOT NULL,
        resource_id UUID,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        ip_address INET,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_audit_workspace_created ON audit_logs(workspace_id, created_at DESC);
      CREATE INDEX idx_audit_resource ON audit_logs(resource_type, resource_id);

      CREATE TABLE outbox_events (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID REFERENCES workspaces(id) ON DELETE SET NULL,
        event_type VARCHAR(150) NOT NULL,
        aggregate_type VARCHAR(80) NOT NULL,
        aggregate_id UUID NOT NULL,
        payload JSONB NOT NULL,
        published_at TIMESTAMPTZ,
        attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_outbox_pending ON outbox_events(created_at) WHERE published_at IS NULL;
    `);

    await this.applyRls(queryRunner);
  }

  private async applyRls(queryRunner: QueryRunner): Promise<void> {
    // workspace-scoped tenant tables
    const tenantTables = [
      'workspace_roles','workspace_members','portfolios','assets','domains',
      'asset_configs','deployments','integrations','audit_logs','outbox_events'
    ];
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

    // workspaces: visible to current workspace context, or to authenticated user via membership.
    await queryRunner.query(`
      ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
      ALTER TABLE workspaces FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS workspaces_select ON workspaces;
      CREATE POLICY workspaces_select ON workspaces
        FOR SELECT
        USING (
          id = NULLIF(current_setting('app.workspace_id', true), '')::uuid
          OR EXISTS (
            SELECT 1 FROM workspace_members wm
            WHERE wm.workspace_id = workspaces.id
              AND wm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
              AND wm.status = 'active'
          )
        );
      DROP POLICY IF EXISTS workspaces_insert ON workspaces;
      CREATE POLICY workspaces_insert ON workspaces
        FOR INSERT
        WITH CHECK (true);
      DROP POLICY IF EXISTS workspaces_update ON workspaces;
      CREATE POLICY workspaces_update ON workspaces
        FOR UPDATE
        USING (id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS outbox_events CASCADE;
      DROP TABLE IF EXISTS audit_logs CASCADE;
      DROP TABLE IF EXISTS integrations CASCADE;
      DROP TABLE IF EXISTS deployments CASCADE;
      DROP TABLE IF EXISTS asset_configs CASCADE;
      DROP TABLE IF EXISTS domains CASCADE;
      DROP TABLE IF EXISTS assets CASCADE;
      DROP TABLE IF EXISTS portfolios CASCADE;
      DROP TABLE IF EXISTS workspace_members CASCADE;
      DROP TABLE IF EXISTS workspace_roles CASCADE;
      DROP TABLE IF EXISTS workspaces CASCADE;
      DROP TABLE IF EXISTS auth_sessions CASCADE;
      DROP TABLE IF EXISTS auth_identities CASCADE;
      DROP TABLE IF EXISTS users CASCADE;
      DROP TYPE IF EXISTS integration_status;
      DROP TYPE IF EXISTS deployment_status;
      DROP TYPE IF EXISTS deployment_environment;
      DROP TYPE IF EXISTS ssl_status;
      DROP TYPE IF EXISTS verification_status;
      DROP TYPE IF EXISTS domain_type;
      DROP TYPE IF EXISTS asset_status;
      DROP TYPE IF EXISTS asset_type;
      DROP TYPE IF EXISTS portfolio_status;
      DROP TYPE IF EXISTS member_status;
      DROP TYPE IF EXISTS workspace_type;
      DROP TYPE IF EXISTS workspace_status;
      DROP TYPE IF EXISTS user_status;
    `);
  }
}
