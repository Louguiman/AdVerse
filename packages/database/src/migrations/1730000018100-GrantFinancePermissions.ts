import { MigrationInterface, QueryRunner } from 'typeorm';

export class GrantFinancePermissions1730000018100 implements MigrationInterface {
  name = 'GrantFinancePermissions1730000018100';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE workspace_roles
      SET permissions = permissions || '"finance.manage"'::jsonb
      WHERE key IN ('admin', 'operator')
        AND NOT (permissions ? 'finance.manage')
    `);
    await queryRunner.query(`
      UPDATE workspace_roles
      SET permissions = permissions || '"finance.read"'::jsonb
      WHERE key = 'operator'
        AND NOT (permissions ? 'finance.read')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE workspace_roles
      SET permissions = (
        SELECT COALESCE(jsonb_agg(value), '[]'::jsonb)
        FROM jsonb_array_elements(permissions) AS value
        WHERE value NOT IN ('"finance.read"'::jsonb, '"finance.manage"'::jsonb)
      )
      WHERE key IN ('admin', 'operator')
    `);
  }
}
