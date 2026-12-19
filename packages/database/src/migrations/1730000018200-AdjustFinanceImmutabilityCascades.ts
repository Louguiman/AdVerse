import { MigrationInterface, QueryRunner } from 'typeorm';

export class AdjustFinanceImmutabilityCascades1730000018200 implements MigrationInterface {
  name = 'AdjustFinanceImmutabilityCascades1730000018200';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION reject_finance_entry_mutation()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        IF pg_trigger_depth() > 1 THEN
          IF TG_OP = 'DELETE' THEN
            RETURN OLD;
          END IF;
          RETURN NEW;
        END IF;
        RAISE EXCEPTION 'finance ledger records are immutable';
      END;
      $$
    `);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION protect_posted_finance_transaction()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        IF pg_trigger_depth() > 1 THEN
          IF TG_OP = 'DELETE' THEN
            RETURN OLD;
          END IF;
          RETURN NEW;
        END IF;
        IF TG_OP = 'DELETE' AND OLD.status = 'posted' THEN
          RAISE EXCEPTION 'posted finance transactions are immutable';
        END IF;
        IF TG_OP = 'UPDATE' AND OLD.status = 'posted' THEN
          RAISE EXCEPTION 'posted finance transactions are immutable';
        END IF;
        IF TG_OP = 'DELETE' THEN
          RETURN OLD;
        END IF;
        RETURN NEW;
      END;
      $$
    `);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION protect_approved_cost_allocation()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        IF pg_trigger_depth() > 1 THEN
          IF TG_OP = 'DELETE' THEN
            RETURN OLD;
          END IF;
          RETURN NEW;
        END IF;
        IF TG_OP = 'DELETE' AND OLD.status = 'approved' THEN
          RAISE EXCEPTION 'approved cost allocations are immutable';
        END IF;
        IF TG_OP = 'UPDATE' AND OLD.status = 'approved' THEN
          RAISE EXCEPTION 'approved cost allocations are immutable';
        END IF;
        IF TG_OP = 'DELETE' THEN
          RETURN OLD;
        END IF;
        RETURN NEW;
      END;
      $$
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION reject_finance_entry_mutation()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        RAISE EXCEPTION 'finance ledger records are immutable';
      END;
      $$
    `);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION protect_posted_finance_transaction()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        IF TG_OP = 'DELETE' AND OLD.status = 'posted' THEN
          RAISE EXCEPTION 'posted finance transactions are immutable';
        END IF;
        IF TG_OP = 'UPDATE' AND OLD.status = 'posted' THEN
          RAISE EXCEPTION 'posted finance transactions are immutable';
        END IF;
        IF TG_OP = 'DELETE' THEN
          RETURN OLD;
        END IF;
        RETURN NEW;
      END;
      $$
    `);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION protect_approved_cost_allocation()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        IF TG_OP = 'DELETE' AND OLD.status = 'approved' THEN
          RAISE EXCEPTION 'approved cost allocations are immutable';
        END IF;
        IF TG_OP = 'UPDATE' AND OLD.status = 'approved' THEN
          RAISE EXCEPTION 'approved cost allocations are immutable';
        END IF;
        IF TG_OP = 'DELETE' THEN
          RETURN OLD;
        END IF;
        RETURN NEW;
      END;
      $$
    `);
  }
}
