import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTenantProductization1730000020000 implements MigrationInterface {
  name = 'CreateTenantProductization1730000020000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE organization_status_enum AS ENUM ('active','suspended','archived'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE organization_role_enum AS ENUM ('owner','admin','member'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE workspace_invitation_status_enum AS ENUM ('pending','accepted','revoked','expired'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE tenant_plan_status_enum AS ENUM ('active','deprecated','archived'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE workspace_subscription_status_enum AS ENUM ('trialing','active','canceled'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE support_ticket_status_enum AS ENUM ('open','pending','resolved','closed'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE support_ticket_priority_enum AS ENUM ('low','normal','high','urgent'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`
      CREATE TABLE organizations (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        key varchar(80) NOT NULL UNIQUE,
        name varchar(160) NOT NULL,
        slug varchar(100) NOT NULL UNIQUE,
        status organization_status_enum NOT NULL DEFAULT 'active',
        settings jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE TABLE organization_members (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role organization_role_enum NOT NULL DEFAULT 'member',
        status member_status NOT NULL DEFAULT 'active',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id, user_id)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_organization_members_user ON organization_members (user_id, status)`);
    await queryRunner.query(`ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL`);
    await queryRunner.query(`
      CREATE TABLE tenant_plans (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        key varchar(60) NOT NULL UNIQUE,
        name varchar(120) NOT NULL,
        description text,
        status tenant_plan_status_enum NOT NULL DEFAULT 'active',
        limits jsonb NOT NULL DEFAULT '{}'::jsonb,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE TABLE plan_entitlements (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        plan_id uuid NOT NULL REFERENCES tenant_plans(id) ON DELETE CASCADE,
        key varchar(80) NOT NULL,
        value numeric(24,6) NOT NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (plan_id, key)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE workspace_invitations (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        email varchar(320) NOT NULL,
        role_id uuid NOT NULL REFERENCES workspace_roles(id) ON DELETE RESTRICT,
        token_hash varchar(64) NOT NULL UNIQUE,
        status workspace_invitation_status_enum NOT NULL DEFAULT 'pending',
        invited_by uuid REFERENCES users(id) ON DELETE SET NULL,
        expires_at timestamptz NOT NULL,
        accepted_at timestamptz,
        accepted_by uuid REFERENCES users(id) ON DELETE SET NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_workspace_invitations_workspace_status ON workspace_invitations (workspace_id, status, created_at DESC)`);
    await queryRunner.query(`
      CREATE TABLE workspace_subscriptions (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        plan_id uuid NOT NULL REFERENCES tenant_plans(id) ON DELETE RESTRICT,
        status workspace_subscription_status_enum NOT NULL DEFAULT 'active',
        started_at timestamptz NOT NULL DEFAULT now(),
        current_period_end timestamptz,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, plan_id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE workspace_feature_flags (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key varchar(100) NOT NULL,
        enabled boolean NOT NULL DEFAULT false,
        rollout numeric(5,4) NOT NULL DEFAULT 1.0000,
        description text,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, key)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE workspace_quota_counters (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        resource_key varchar(100) NOT NULL,
        window_start timestamptz NOT NULL,
        used integer NOT NULL DEFAULT 0,
        limit_value integer NOT NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, resource_key, window_start)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE support_tickets (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key varchar(100) NOT NULL,
        subject varchar(200) NOT NULL,
        status support_ticket_status_enum NOT NULL DEFAULT 'open',
        priority support_ticket_priority_enum NOT NULL DEFAULT 'normal',
        requester_id uuid REFERENCES users(id) ON DELETE SET NULL,
        assignee_id uuid REFERENCES users(id) ON DELETE SET NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        closed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, key)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE support_ticket_messages (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
        author_id uuid REFERENCES users(id) ON DELETE SET NULL,
        body text NOT NULL,
        internal boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_support_ticket_messages_ticket ON support_ticket_messages (workspace_id, ticket_id, created_at)`);
    await queryRunner.query(`
      DO $$
      DECLARE t text;
      BEGIN
        FOREACH t IN ARRAY ARRAY['workspace_invitations','workspace_subscriptions','workspace_feature_flags','workspace_quota_counters','support_tickets','support_ticket_messages'] LOOP
          EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
          EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
          EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (workspace_id = NULLIF(current_setting(''app.workspace_id'', true), '''')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting(''app.workspace_id'', true), '''')::uuid)', t);
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
            EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO adverse_app', t);
          END IF;
        END LOOP;
      END;
      $$
    `);
    await queryRunner.query(`
      ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
      ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
      CREATE POLICY tenant_user_isolation ON organizations
        USING (
          created_by = NULLIF(current_setting('app.user_id', true), '')::uuid
          OR EXISTS (
            SELECT 1 FROM workspaces w
            JOIN workspace_members wm ON wm.workspace_id = w.id
            WHERE w.organization_id = organizations.id
              AND wm.user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
              AND wm.status = 'active'
          )
        )
        WITH CHECK (created_by = NULLIF(current_setting('app.user_id', true), '')::uuid);
    `);
    await queryRunner.query(`
      ALTER TABLE organization_members ENABLE ROW LEVEL SECURITY;
      ALTER TABLE organization_members FORCE ROW LEVEL SECURITY;
      CREATE POLICY tenant_user_isolation ON organization_members
        USING (
          user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
          OR organization_id IN (
            SELECT id FROM organizations WHERE created_by = NULLIF(current_setting('app.user_id', true), '')::uuid
          )
        )
        WITH CHECK (
          organization_id IN (
            SELECT id FROM organizations WHERE created_by = NULLIF(current_setting('app.user_id', true), '')::uuid
          )
        );
    `);
    await queryRunner.query(`
      DO $$
      DECLARE t text;
      BEGIN
        FOREACH t IN ARRAY ARRAY['tenant_plans','plan_entitlements'] LOOP
          EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
          EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
          EXECUTE format('CREATE POLICY public_catalog ON %I USING (true) WITH CHECK (true)', t);
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
            EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO adverse_app', t);
          END IF;
        END LOOP;
      END;
      $$
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
          GRANT SELECT, INSERT, UPDATE, DELETE ON organizations, organization_members TO adverse_app;
        END IF;
      END;
      $$
    `);
    await queryRunner.query(`
      INSERT INTO tenant_plans (key, name, description, status, limits) VALUES
        ('starter', 'Starter', 'Single-team starter plan', 'active', '{"workspaces":1,"members":5,"assets":25,"apiRequestsPerMinute":120,"agentRunsPerMonth":500}'::jsonb),
        ('growth', 'Growth', 'Growing publisher plan', 'active', '{"workspaces":5,"members":25,"assets":250,"apiRequestsPerMinute":600,"agentRunsPerMonth":5000}'::jsonb),
        ('scale', 'Scale', 'Multi-tenant scale plan', 'active', '{"workspaces":50,"members":250,"assets":5000,"apiRequestsPerMinute":3000,"agentRunsPerMonth":50000}'::jsonb)
      ON CONFLICT (key) DO NOTHING
    `);
    await queryRunner.query(`
      INSERT INTO plan_entitlements (plan_id, key, value)
      SELECT p.id, e.key, e.value
      FROM tenant_plans p
      CROSS JOIN (VALUES
        ('max_workspaces', 1::numeric),
        ('max_members', 5::numeric),
        ('max_assets', 25::numeric),
        ('api_requests_per_minute', 120::numeric),
        ('agent_runs_per_month', 500::numeric)
      ) AS e(key, value)
      WHERE p.key = 'starter'
      ON CONFLICT (plan_id, key) DO NOTHING
    `);
    await queryRunner.query(`
      INSERT INTO plan_entitlements (plan_id, key, value)
      SELECT p.id, e.key, e.value
      FROM tenant_plans p
      CROSS JOIN (VALUES
        ('max_workspaces', 5::numeric),
        ('max_members', 25::numeric),
        ('max_assets', 250::numeric),
        ('api_requests_per_minute', 600::numeric),
        ('agent_runs_per_month', 5000::numeric)
      ) AS e(key, value)
      WHERE p.key = 'growth'
      ON CONFLICT (plan_id, key) DO NOTHING
    `);
    await queryRunner.query(`
      INSERT INTO plan_entitlements (plan_id, key, value)
      SELECT p.id, e.key, e.value
      FROM tenant_plans p
      CROSS JOIN (VALUES
        ('max_workspaces', 50::numeric),
        ('max_members', 250::numeric),
        ('max_assets', 5000::numeric),
        ('api_requests_per_minute', 3000::numeric),
        ('agent_runs_per_month', 50000::numeric)
      ) AS e(key, value)
      WHERE p.key = 'scale'
      ON CONFLICT (plan_id, key) DO NOTHING
    `);
    await queryRunner.query(`
      INSERT INTO workspace_subscriptions (workspace_id, plan_id, status, started_at)
      SELECT w.id, p.id, 'active', now()
      FROM workspaces w
      CROSS JOIN tenant_plans p
      WHERE p.key = 'starter'
        AND NOT EXISTS (SELECT 1 FROM workspace_subscriptions s WHERE s.workspace_id = w.id)
    `);
    await queryRunner.query(`
      UPDATE workspace_roles wr
      SET permissions = (
        SELECT COALESCE(jsonb_agg(DISTINCT permission), '[]'::jsonb)
        FROM jsonb_array_elements_text(
          wr.permissions || '["org.manage","workspace.manage","plans.read","plans.manage","flags.read","flags.manage","support.read","support.manage"]'::jsonb
        ) AS permission
      )
      WHERE is_system = true AND key IN ('admin', 'operator')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE workspace_roles wr
      SET permissions = (
        SELECT COALESCE(jsonb_agg(permission), '[]'::jsonb)
        FROM jsonb_array_elements_text(wr.permissions) AS permission
        WHERE permission <> ALL (ARRAY[
          'org.manage','workspace.manage','plans.read','plans.manage','flags.read','flags.manage','support.read','support.manage'
        ])
      )
      WHERE is_system = true AND key IN ('admin', 'operator')
    `);
    await queryRunner.query(`DROP POLICY IF EXISTS tenant_user_isolation ON organizations`);
    await queryRunner.query(`ALTER TABLE workspaces DROP COLUMN IF EXISTS organization_id`);
    await queryRunner.query(`DROP TABLE IF EXISTS support_ticket_messages`);
    await queryRunner.query(`DROP TABLE IF EXISTS support_tickets`);
    await queryRunner.query(`DROP TABLE IF EXISTS workspace_quota_counters`);
    await queryRunner.query(`DROP TABLE IF EXISTS workspace_feature_flags`);
    await queryRunner.query(`DROP TABLE IF EXISTS workspace_subscriptions`);
    await queryRunner.query(`DROP TABLE IF EXISTS workspace_invitations`);
    await queryRunner.query(`DROP TABLE IF EXISTS plan_entitlements`);
    await queryRunner.query(`DROP TABLE IF EXISTS tenant_plans`);
    await queryRunner.query(`DROP TABLE IF EXISTS organization_members`);
    await queryRunner.query(`DROP TABLE IF EXISTS organizations`);
    await queryRunner.query(`DROP TYPE IF EXISTS support_ticket_priority_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS support_ticket_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS workspace_subscription_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS tenant_plan_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS workspace_invitation_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS organization_role_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS organization_status_enum`);
  }
}
