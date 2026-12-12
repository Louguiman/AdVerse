import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLaunchedOpportunityStatus1730000004000 implements MigrationInterface {
  name = 'AddLaunchedOpportunityStatus1730000004000';
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TYPE opportunity_status ADD VALUE IF NOT EXISTS 'enriching'`);
    await queryRunner.query(`ALTER TYPE opportunity_status ADD VALUE IF NOT EXISTS 'launched'`);
  }
  public async down(): Promise<void> {}
}
