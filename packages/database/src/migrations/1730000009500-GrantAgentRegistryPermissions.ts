import { MigrationInterface, QueryRunner } from 'typeorm';

export class GrantAgentRegistryPermissions1730000009500 implements MigrationInterface {
  name = 'GrantAgentRegistryPermissions1730000009500';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE workspace_roles
      SET permissions = permissions || '["agents.read","agents.manage"]'::jsonb
      WHERE is_system = true AND key = 'admin' AND NOT (permissions @> '["agents.manage"]'::jsonb);

      UPDATE workspace_roles
      SET permissions = permissions || '["agents.read"]'::jsonb
      WHERE is_system = true AND key IN ('editor','analyst','operator') AND NOT (permissions @> '["agents.read"]'::jsonb);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE workspace_roles r
      SET permissions = COALESCE((
        SELECT jsonb_agg(value)
        FROM jsonb_array_elements(r.permissions) value
        WHERE value::text NOT IN ('"agents.read"', '"agents.manage"')
      ), '[]'::jsonb)
      WHERE r.is_system = true;
    `);
  }
}
