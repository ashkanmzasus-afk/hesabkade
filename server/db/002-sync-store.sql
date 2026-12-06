-- Hesabkade: safe, repeatable sync-store migration for PostgreSQL 14+.
-- IMPORTANT: This migration never drops or truncates sync tables.
-- It adapts the legacy typed tables from 001-schema.sql to the columns used by
-- server/src/nest/pg-repo.ts. Run only after 001-schema.sql has completed.
-- The application role must remain a non-owner, non-superuser role for RLS.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.companies') IS NULL THEN
    RAISE EXCEPTION 'Missing public.companies. Run 001-schema.sql first; no changes were committed.';
  END IF;
END
$$;

-- Generic offline-first entity store. IF NOT EXISTS alone does not validate an
-- existing table's shape, so the checks below fail safely on incompatible layouts.
CREATE TABLE IF NOT EXISTS public.entities (
  company_id uuid NOT NULL REFERENCES public.companies(id),
  entity text NOT NULL,
  entity_id text NOT NULL,
  version bigint NOT NULL,
  data jsonb,
  deleted boolean NOT NULL DEFAULT false,
  seq bigserial UNIQUE,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, entity, entity_id)
);

-- Create the new sync operation table when absent. Existing 001 table is adapted below.
CREATE TABLE IF NOT EXISTS public.sync_ops (
  op_id uuid PRIMARY KEY,
  company_id uuid NOT NULL REFERENCES public.companies(id),
  user_id uuid,
  device_id text NOT NULL,
  entity text NOT NULL,
  entity_id text NOT NULL,
  op text NOT NULL,
  base_version bigint,
  status text NOT NULL,
  result_version bigint,
  seq bigint,
  reason text,
  received_at timestamptz NOT NULL DEFAULT now()
);

-- Preserve legacy sync_ops rows while adapting UUID identifiers to the text IDs
-- used by the current sync engine. Remove only the obsolete device_id FK; keep data.
DO $$
DECLARE
  c record;
  v_type text;
BEGIN
  FOR c IN
    SELECT con.conname
    FROM pg_constraint con
    WHERE con.conrelid = 'public.sync_ops'::regclass
      AND con.contype = 'f'
      AND EXISTS (
        SELECT 1
        FROM unnest(con.conkey) AS k(attnum)
        JOIN pg_attribute a
          ON a.attrelid = con.conrelid AND a.attnum = k.attnum
        WHERE a.attname = 'device_id'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.sync_ops DROP CONSTRAINT %I', c.conname);
  END LOOP;

  ALTER TABLE public.sync_ops ADD COLUMN IF NOT EXISTS user_id uuid;
  ALTER TABLE public.sync_ops ADD COLUMN IF NOT EXISTS seq bigint;
  ALTER TABLE public.sync_ops ADD COLUMN IF NOT EXISTS reason text;
  ALTER TABLE public.sync_ops ADD COLUMN IF NOT EXISTS received_at timestamptz NOT NULL DEFAULT now();

  SELECT data_type INTO v_type
  FROM information_schema.columns
  WHERE table_schema='public' AND table_name='sync_ops' AND column_name='device_id';
  IF v_type = 'uuid' THEN
    ALTER TABLE public.sync_ops ALTER COLUMN device_id TYPE text USING device_id::text;
  ELSIF v_type NOT IN ('text','character varying','character') OR v_type IS NULL THEN
    RAISE EXCEPTION 'Unsupported sync_ops.device_id type: %', COALESCE(v_type,'missing');
  ELSIF v_type <> 'text' THEN
    ALTER TABLE public.sync_ops ALTER COLUMN device_id TYPE text USING device_id::text;
  END IF;

  SELECT data_type INTO v_type
  FROM information_schema.columns
  WHERE table_schema='public' AND table_name='sync_ops' AND column_name='entity_id';
  IF v_type = 'uuid' THEN
    ALTER TABLE public.sync_ops ALTER COLUMN entity_id TYPE text USING entity_id::text;
  ELSIF v_type NOT IN ('text','character varying','character') OR v_type IS NULL THEN
    RAISE EXCEPTION 'Unsupported sync_ops.entity_id type: %', COALESCE(v_type,'missing');
  ELSIF v_type <> 'text' THEN
    ALTER TABLE public.sync_ops ALTER COLUMN entity_id TYPE text USING entity_id::text;
  END IF;
END
$$;

-- Create conflict store if absent, or add the current repository's fields to
-- the legacy table without removing its old columns or conflict history.
CREATE TABLE IF NOT EXISTS public.sync_conflicts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  op_id uuid,
  entity text NOT NULL,
  entity_id text NOT NULL,
  reason text,
  server_version bigint,
  server_data jsonb,
  client_payload jsonb,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE
  v_type text;
BEGIN
  ALTER TABLE public.sync_conflicts ADD COLUMN IF NOT EXISTS op_id uuid;
  ALTER TABLE public.sync_conflicts ADD COLUMN IF NOT EXISTS reason text;
  ALTER TABLE public.sync_conflicts ADD COLUMN IF NOT EXISTS client_payload jsonb;

  SELECT data_type INTO v_type
  FROM information_schema.columns
  WHERE table_schema='public' AND table_name='sync_conflicts' AND column_name='entity_id';
  IF v_type = 'uuid' THEN
    ALTER TABLE public.sync_conflicts ALTER COLUMN entity_id TYPE text USING entity_id::text;
  ELSIF v_type NOT IN ('text','character varying','character') OR v_type IS NULL THEN
    RAISE EXCEPTION 'Unsupported sync_conflicts.entity_id type: %', COALESCE(v_type,'missing');
  ELSIF v_type <> 'text' THEN
    ALTER TABLE public.sync_conflicts ALTER COLUMN entity_id TYPE text USING entity_id::text;
  END IF;
END
$$;

-- Verify the columns and types that PgRepo actually queries. Abort rather than
-- guessing or destructively replacing an unexpected pre-existing structure.
DO $$
DECLARE
  item record;
  actual_type text;
BEGIN
  FOR item IN
    SELECT * FROM (VALUES
      ('entities','company_id','uuid'),
      ('entities','entity','text'),
      ('entities','entity_id','text'),
      ('entities','version','bigint'),
      ('entities','data','jsonb'),
      ('entities','deleted','boolean'),
      ('entities','seq','bigint'),
      ('sync_ops','op_id','uuid'),
      ('sync_ops','company_id','uuid'),
      ('sync_ops','user_id','uuid'),
      ('sync_ops','device_id','text'),
      ('sync_ops','entity','text'),
      ('sync_ops','entity_id','text'),
      ('sync_ops','op','text'),
      ('sync_ops','base_version','bigint'),
      ('sync_ops','status','text'),
      ('sync_ops','result_version','bigint'),
      ('sync_ops','seq','bigint'),
      ('sync_ops','reason','text'),
      ('sync_conflicts','company_id','uuid'),
      ('sync_conflicts','op_id','uuid'),
      ('sync_conflicts','entity','text'),
      ('sync_conflicts','entity_id','text'),
      ('sync_conflicts','reason','text'),
      ('sync_conflicts','server_version','bigint'),
      ('sync_conflicts','server_data','jsonb'),
      ('sync_conflicts','client_payload','jsonb')
    ) AS expected(table_name,column_name,data_type)
  LOOP
    SELECT c.data_type INTO actual_type
    FROM information_schema.columns c
    WHERE c.table_schema='public'
      AND c.table_name=item.table_name
      AND c.column_name=item.column_name;

    IF actual_type IS DISTINCT FROM item.data_type THEN
      RAISE EXCEPTION 'Schema mismatch: %.% expected %, found %',
        item.table_name, item.column_name, item.data_type, COALESCE(actual_type,'missing');
    END IF;
  END LOOP;
END
$$;

CREATE INDEX IF NOT EXISTS ix_entities_seq
  ON public.entities(company_id, seq);

CREATE UNIQUE INDEX IF NOT EXISTS ux_entities_jkey
  ON public.entities(company_id, (data->>'key'))
  WHERE entity='journals' AND NOT deleted AND data->>'key' IS NOT NULL;

-- Enable tenant isolation and create the policy only if it is not already present.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['entities','sync_ops','sync_conflicts'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);

    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname='public' AND tablename=t AND policyname='tenant'
    ) THEN
      EXECUTE format(
        'CREATE POLICY tenant ON public.%I USING (company_id = NULLIF(current_setting(''app.company_id'', true), '''')::uuid) WITH CHECK (company_id = NULLIF(current_setting(''app.company_id'', true), '''')::uuid)',
        t
      );
    END IF;
  END LOOP;
END
$$;

-- Grant the live application role access to these tables and the entities sequence.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='heesabka_hkapp') THEN
    RAISE EXCEPTION 'Database role heesabka_hkapp does not exist; migration rolled back.';
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO heesabka_hkapp;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.entities, public.sync_ops, public.sync_conflicts
  TO heesabka_hkapp;

DO $$
DECLARE
  seq_name text;
BEGIN
  seq_name := pg_get_serial_sequence('public.entities', 'seq');
  IF seq_name IS NOT NULL THEN
    EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO heesabka_hkapp', seq_name);
  END IF;
END
$$;

COMMIT;
