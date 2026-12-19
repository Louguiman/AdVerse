import { MigrationInterface, QueryRunner } from 'typeorm';

export class GrantAnalyticsPermissions1730000019100 implements MigrationInterface {
  name = 'GrantAnalyticsPermissions1730000019100';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE workspace_roles
      SET permissions = permissions || '"analytics.manage"'::jsonb
      WHERE key IN ('admin', 'operator')
        AND NOT (permissions ? 'analytics.manage')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE workspace_roles
      SET permissions = (
        SELECT COALESCE(jsonb_agg(value), '[]'::jsonb)
        FROM jsonb_array_elements(permissions) AS value
        WHERE value <> '"analytics.manage"'::jsonb
      )
      WHERE key IN ('admin', 'operator')
    `);
  }
}
