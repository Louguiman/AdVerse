import { MigrationInterface, QueryRunner } from 'typeorm';

export class FixWorkspaceRlsPolicies1730000000600 implements MigrationInterface {
  name = 'FixWorkspaceRlsPolicies1730000000600';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP POLICY IF EXISTS workspaces_workspace_isolation ON workspaces;
      DROP POLICY IF EXISTS workspaces_select ON workspaces;
      DROP POLICY IF EXISTS workspaces_insert ON workspaces;
      DROP POLICY IF EXISTS workspaces_update ON workspaces;
      DROP POLICY IF EXISTS workspaces_write ON workspaces;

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
      -- Insert is controlled by application bootstrap/admin flow; row is self-scoped by id.
      CREATE POLICY workspaces_insert ON workspaces
        FOR INSERT
        WITH CHECK (true);
      CREATE POLICY workspaces_update ON workspaces
        FOR UPDATE
        USING (id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP POLICY IF EXISTS workspaces_update ON workspaces;
      DROP POLICY IF EXISTS workspaces_insert ON workspaces;
      DROP POLICY IF EXISTS workspaces_select ON workspaces;
      CREATE POLICY workspaces_workspace_isolation ON workspaces
        USING (id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
    `);
  }
}
