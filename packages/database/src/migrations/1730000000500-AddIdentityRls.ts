import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Identity tables (users/auth_identities/auth_sessions) are global and protected by
 * application-layer auth. Tenant tables use workspace RLS (see foundation migration).
 * This migration adds a helper policy allowing users to read their own memberships
 * across workspaces (needed for workspace picker after login) while keeping writes
 * workspace-scoped.
 */
export class AddIdentityRls1730000000500 implements MigrationInterface {
  name = 'AddIdentityRls1730000000500';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP POLICY IF EXISTS workspace_members_workspace_isolation ON workspace_members;
      CREATE POLICY workspace_members_select_own_or_workspace ON workspace_members
        FOR SELECT
        USING (
          workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid
          OR user_id = NULLIF(current_setting('app.user_id', true), '')::uuid
        );
      CREATE POLICY workspace_members_write_workspace ON workspace_members
        FOR INSERT
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
      CREATE POLICY workspace_members_update_workspace ON workspace_members
        FOR UPDATE
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
      CREATE POLICY workspace_members_delete_workspace ON workspace_members
        FOR DELETE
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP POLICY IF EXISTS workspace_members_delete_workspace ON workspace_members;
      DROP POLICY IF EXISTS workspace_members_update_workspace ON workspace_members;
      DROP POLICY IF EXISTS workspace_members_write_workspace ON workspace_members;
      DROP POLICY IF EXISTS workspace_members_select_own_or_workspace ON workspace_members;
      CREATE POLICY workspace_members_workspace_isolation ON workspace_members
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
    `);
  }
}
