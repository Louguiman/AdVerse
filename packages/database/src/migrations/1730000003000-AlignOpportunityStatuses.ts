import { MigrationInterface, QueryRunner } from 'typeorm';

export class AlignOpportunityStatuses1730000003000 implements MigrationInterface {
  name = 'AlignOpportunityStatuses1730000003000';
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TYPE opportunity_status ADD VALUE IF NOT EXISTS 'under_review'`);
    await queryRunner.query(`ALTER TYPE opportunity_status ADD VALUE IF NOT EXISTS 'launch_proposed'`);
    await queryRunner.query(`ALTER TYPE opportunity_status ADD VALUE IF NOT EXISTS 'monitoring'`);
  }
  public async down(): Promise<void> { /* postgres enum values are not safely removable */ }
}
