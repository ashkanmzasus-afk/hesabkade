-- ذخیره‌گاه همگام‌سازی: موجودیت‌ها با شناسه محلی دستگاه (متن) و نسخه ردیف. جدول‌های تایپ‌دار 001 بعداً از روی این داده پر می‌شوند (projection).
DROP TABLE IF EXISTS sync_conflicts; DROP TABLE IF EXISTS sync_ops;
CREATE TABLE entities(company_id uuid NOT NULL REFERENCES companies, entity text NOT NULL, entity_id text NOT NULL, version bigint NOT NULL, data jsonb, deleted boolean NOT NULL DEFAULT false, seq bigserial UNIQUE, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(company_id,entity,entity_id));
CREATE INDEX ix_entities_seq ON entities(company_id,seq);
CREATE UNIQUE INDEX ux_entities_jkey ON entities(company_id,(data->>'key')) WHERE entity='journals' AND NOT deleted AND data->>'key' IS NOT NULL;
CREATE TABLE sync_ops(op_id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies, user_id uuid, device_id text NOT NULL, entity text NOT NULL, entity_id text NOT NULL, op text NOT NULL, base_version bigint, status text NOT NULL, result_version bigint, seq bigint, reason text, received_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE sync_conflicts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES companies, op_id uuid, entity text NOT NULL, entity_id text NOT NULL, reason text, server_version bigint, server_data jsonb, client_payload jsonb, status text NOT NULL DEFAULT 'open' CHECK(status IN('open','resolved')), created_at timestamptz NOT NULL DEFAULT now());
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['entities','sync_ops','sync_conflicts'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY tenant ON %I USING (company_id = NULLIF(current_setting(''app.company_id'',true),'''')::uuid) WITH CHECK (company_id = NULLIF(current_setting(''app.company_id'',true),'''')::uuid)',t);
END LOOP; END $$;
