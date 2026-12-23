import { MigrationInterface, QueryRunner } from 'typeorm';

export class HardenCompositeForeignKeys1730000028000 implements MigrationInterface {
  name = 'HardenCompositeForeignKeys1730000028000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      DECLARE
        v_rec record;
        v_ws_child smallint;
        v_ws_parent smallint;
        v_id_parent smallint;
        v_idx_name text;
        v_fk_name text;
      BEGIN
        FOR v_rec IN
          SELECT c.oid AS child_oid, c.relname AS child_table,
                 r.oid AS parent_oid, r.relname AS parent_table,
                 fk.conname, fk.conkey, a.attname AS child_col
          FROM pg_constraint fk
          JOIN pg_class c ON c.oid = fk.conrelid
          JOIN pg_namespace n ON n.oid = c.relnamespace
          JOIN pg_class r ON r.oid = fk.confrelid
          JOIN unnest(fk.conkey) WITH ORDINALITY AS u(catt, ord) ON true
          JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = u.catt
          WHERE n.nspname = 'public' AND fk.contype = 'f'
            AND array_length(fk.conkey, 1) = 1
            AND EXISTS (
              SELECT 1 FROM information_schema.columns col
              WHERE col.table_schema = 'public' AND col.table_name = c.relname AND col.column_name = 'workspace_id'
            )
            AND EXISTS (
              SELECT 1 FROM information_schema.columns col
              WHERE col.table_schema = 'public' AND col.table_name = r.relname AND col.column_name = 'workspace_id'
            )
            AND EXISTS (
              SELECT 1 FROM pg_attribute pa
              WHERE pa.attrelid = r.oid AND pa.attname = 'id'
            )
        LOOP
          SELECT attnum INTO v_ws_child FROM pg_attribute WHERE attrelid = v_rec.child_oid AND attname = 'workspace_id';
          SELECT attnum INTO v_ws_parent FROM pg_attribute WHERE attrelid = v_rec.parent_oid AND attname = 'workspace_id';
          SELECT attnum INTO v_id_parent FROM pg_attribute WHERE attrelid = v_rec.parent_oid AND attname = 'id';

          IF v_rec.child_col = 'workspace_id'
             OR (array_position(v_rec.conkey, v_ws_child) IS NOT NULL)
          THEN
            CONTINUE;
          END IF;

          v_idx_name := 'uq_sw_' || left(v_rec.parent_table, 32) || '_' || substr(md5(v_rec.parent_table), 1, 6) || '_wid_id';
          EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS %I ON public.%I (workspace_id, id)', v_idx_name, v_rec.parent_table);

          v_fk_name := 'fk_sw_' || left(v_rec.child_table, 18) || '_' || left(v_rec.child_col, 10) || '_' || substr(md5(v_rec.conname), 1, 6);
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint existing
            WHERE existing.conrelid = v_rec.child_oid AND existing.conname = v_fk_name
          ) THEN
            EXECUTE format(
              'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (workspace_id, %I) REFERENCES public.%I (workspace_id, id)',
              v_rec.child_table, v_fk_name, v_rec.child_col, v_rec.parent_table
            );
          END IF;
        END LOOP;
      END
      $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      DECLARE
        v_rec record;
      BEGIN
        FOR v_rec IN
          SELECT c.relname AS table_name, con.conname
          FROM pg_constraint con
          JOIN pg_class c ON c.oid = con.conrelid
          JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND con.contype = 'f' AND con.conname LIKE 'fk_sw_%'
        LOOP
          EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', v_rec.table_name, v_rec.conname);
        END LOOP;

        FOR v_rec IN
          SELECT indexname FROM pg_indexes
          WHERE schemaname = 'public' AND indexname LIKE 'uq_sw_%_wid_id'
        LOOP
          EXECUTE format('DROP INDEX IF EXISTS public.%I', v_rec.indexname);
        END LOOP;
      END
      $$;
    `);
  }
}
