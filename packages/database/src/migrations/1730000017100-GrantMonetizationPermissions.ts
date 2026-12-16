import { MigrationInterface, QueryRunner } from 'typeorm';

export class GrantMonetizationPermissions1730000017100 implements MigrationInterface {
  name = 'GrantMonetizationPermissions1730000017100';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE workspace_roles
      SET permissions = permissions || '["monetization.read","monetization.manage"]'::jsonb
      WHERE is_system = true AND key IN ('owner','admin') AND NOT (permissions @> '["monetization.manage"]'::jsonb);

      UPDATE workspace_roles
      SET permissions = permissions || '["monetization.read"]'::jsonb
      WHERE is_system = true AND key IN ('analyst','operator') AND NOT (permissions @> '["monetization.read"]'::jsonb);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE workspace_roles r
      SET permissions = COALESCE((
        SELECT jsonb_agg(value)
        FROM jsonb_array_elements(r.permissions) value
        WHERE value::text NOT IN ('"monetization.read"', '"monetization.manage"')
      ), '[]'::jsonb)
      WHERE r.is_system = true AND key IN ('owner','admin','analyst','operator');
    `);
  }
}
