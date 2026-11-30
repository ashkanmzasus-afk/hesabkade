-- حساب‌کده — ساختار PostgreSQL سرور (نسخه ۱). نیازمند PostgreSQL ≥ 14.
-- اصول: جداسازی شرکت‌ها با company_id + Row Level Security، شناسه UUID، نسخه‌بندی ردیف‌ها (version) برای تشخیص تعارض،
-- دفتر کل فقط‌افزودنی (اصلاح با سند معکوس)، جلوگیری از ثبت تکراری با sync_ops(op_id) و سابقه تغییرات در audit_log.
-- مبالغ دفتر کل: BIGINT ریال. مبالغ فاکتور/پرداخت/چک: NUMERIC(20,2) به واحد ورودی برنامه (تومان).
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE companies(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), username text UNIQUE NOT NULL, password_hash text NOT NULL, -- argon2id/bcrypt؛ هرگز رمز خام
  full_name text, active boolean NOT NULL DEFAULT true, failed_logins int NOT NULL DEFAULT 0, locked_until timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE TYPE role_t AS ENUM('owner','accountant','warehouse','sales','viewer');
CREATE TABLE memberships(company_id uuid REFERENCES companies ON DELETE CASCADE, user_id uuid REFERENCES users ON DELETE CASCADE, role role_t NOT NULL, PRIMARY KEY(company_id,user_id));
CREATE TABLE devices(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES companies, user_id uuid NOT NULL REFERENCES users, client_device_id text NOT NULL, last_seen timestamptz, UNIQUE(company_id,client_device_id));

-- ستون‌های مشترک هر موجودیت همگام‌شونده: id (همان uuid دستگاه)، version، deleted_at
CREATE TABLE products(id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies, legacy_id text, code text, name text NOT NULL, unit text, min_stock numeric(20,4) DEFAULT 0, sell_price numeric(20,2) DEFAULT 0, opening_qty numeric(20,4) DEFAULT 0, opening_cost numeric(20,2) DEFAULT 0, data jsonb NOT NULL DEFAULT '{}', version bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid, deleted_at timestamptz);
CREATE TABLE parties(id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies, legacy_id text, type text CHECK(type IN('customer','supplier')), name text NOT NULL, data jsonb NOT NULL DEFAULT '{}', version bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid, deleted_at timestamptz);
CREATE TABLE warehouses(id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies, legacy_id text, code text, name text NOT NULL, active boolean DEFAULT true, is_default boolean DEFAULT false, version bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz);
CREATE UNIQUE INDEX ux_wh_default ON warehouses(company_id) WHERE is_default AND deleted_at IS NULL;
CREATE TABLE accounts(id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies, code text NOT NULL, name text NOT NULL, nature text CHECK(nature IN('debit','credit')), level int, parent_code text, party_id uuid REFERENCES parties, active boolean DEFAULT true, is_system boolean DEFAULT false, version bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(company_id,code));

CREATE TABLE invoices(id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies, legacy_id text, no bigint NOT NULL, type text NOT NULL CHECK(type IN('buy','sell')), is_return boolean NOT NULL DEFAULT false, inv_date date NOT NULL, party_id uuid REFERENCES parties, discount numeric(20,2) DEFAULT 0, tax_rate numeric(6,3) DEFAULT 0, tax_included boolean DEFAULT false, paid numeric(20,2) DEFAULT 0, note text, data jsonb NOT NULL DEFAULT '{}', version bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid, deleted_at timestamptz, UNIQUE(company_id,type,is_return,no));
CREATE TABLE invoice_items(invoice_id uuid REFERENCES invoices ON DELETE CASCADE, line_no int, product_id uuid REFERENCES products, warehouse_id uuid REFERENCES warehouses, qty numeric(20,4) NOT NULL CHECK(qty>0), price numeric(20,2) NOT NULL CHECK(price>=0), PRIMARY KEY(invoice_id,line_no));
CREATE TABLE payments(id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies, party_id uuid NOT NULL REFERENCES parties, amount numeric(20,2) NOT NULL CHECK(amount<>0), pay_date date NOT NULL, note text, version bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz);
CREATE TABLE cheques(id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies, chq_type text NOT NULL CHECK(chq_type IN('in','out')), chq_no text, bank text, amount numeric(20,2) NOT NULL CHECK(amount>0), due_date date NOT NULL, party_id uuid REFERENCES parties, status text NOT NULL DEFAULT 'pending', done_at date, note text, version bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz);
CREATE INDEX ix_chq_due ON cheques(company_id,due_date) WHERE deleted_at IS NULL;
CREATE TABLE transfers(id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies, no bigint, from_wh uuid REFERENCES warehouses, to_wh uuid REFERENCES warehouses, tr_date date NOT NULL, note text, data jsonb NOT NULL DEFAULT '{}', version bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, CHECK(from_wh<>to_wh));
CREATE TABLE orders(id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies, no bigint, party_id uuid REFERENCES parties, ord_date date, data jsonb NOT NULL DEFAULT '{}', version bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz);
CREATE TABLE proformas(id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies, no bigint, party_id uuid REFERENCES parties, pf_date date, data jsonb NOT NULL DEFAULT '{}', version bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz);

-- دفتر کل
CREATE TABLE journals(id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies, no bigint NOT NULL, j_date date NOT NULL, description text, reference text, status text NOT NULL DEFAULT 'posted' CHECK(status IN('posted','void')), is_auto boolean NOT NULL DEFAULT false, src_key text, reverses uuid REFERENCES journals, history jsonb, version bigint NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(company_id,no));
CREATE UNIQUE INDEX ux_journal_src ON journals(company_id,src_key) WHERE src_key IS NOT NULL;  -- هر عملیات فقط یک سند خودکار
CREATE TABLE journal_lines(journal_id uuid REFERENCES journals ON DELETE CASCADE, line_no int, account_id uuid NOT NULL REFERENCES accounts, debit bigint NOT NULL DEFAULT 0 CHECK(debit>=0), credit bigint NOT NULL DEFAULT 0 CHECK(credit>=0), CHECK(NOT(debit>0 AND credit>0)), PRIMARY KEY(journal_id,line_no));
CREATE INDEX ix_jl_acc ON journal_lines(account_id);
-- کنترل توازن در پایان تراکنش (deferred)
CREATE FUNCTION chk_journal_balance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE jid uuid := COALESCE(NEW.journal_id, OLD.journal_id); d bigint; c bigint;
BEGIN SELECT COALESCE(SUM(debit),0),COALESCE(SUM(credit),0) INTO d,c FROM journal_lines WHERE journal_id=jid;
 IF EXISTS(SELECT 1 FROM journals WHERE id=jid) AND d<>c THEN RAISE EXCEPTION 'سند % متوازن نیست (بدهکار %, بستانکار %)',jid,d,c; END IF; RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER trg_journal_balance AFTER INSERT OR UPDATE OR DELETE ON journal_lines DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION chk_journal_balance();

-- همگام‌سازی: هر عملیات دستگاه یک بار پذیرفته می‌شود (op_id یکتا)
CREATE TABLE sync_ops(op_id uuid PRIMARY KEY, company_id uuid NOT NULL REFERENCES companies, device_id uuid NOT NULL REFERENCES devices, entity text NOT NULL, entity_id uuid NOT NULL, op text NOT NULL CHECK(op IN('upsert','delete')), base_version bigint, payload jsonb, status text NOT NULL CHECK(status IN('applied','conflict','rejected')), result_version bigint, received_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ix_sync_entity ON sync_ops(company_id,entity,entity_id,received_at);
-- تعارض مالی هرگز با Last-Write-Wins حل نمی‌شود؛ نسخه‌های هر دو طرف نگه داشته و برای بازبینی انسانی علامت می‌خورد
CREATE TABLE sync_conflicts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES companies, entity text NOT NULL, entity_id uuid NOT NULL, server_version bigint, server_data jsonb, client_op_id uuid REFERENCES sync_ops, client_data jsonb, status text NOT NULL DEFAULT 'open' CHECK(status IN('open','resolved')), resolved_by uuid REFERENCES users, resolved_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE audit_log(id bigserial PRIMARY KEY, company_id uuid NOT NULL, user_id uuid, at timestamptz NOT NULL DEFAULT now(), action text NOT NULL, entity text, entity_id uuid, before jsonb, after jsonb, ip inet);
CREATE TABLE backups(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES companies, created_at timestamptz NOT NULL DEFAULT now(), created_by uuid REFERENCES users, size_bytes bigint, location text);

-- جداسازی شرکت‌ها: سرور در ابتدای هر تراکنش SET LOCAL app.company_id = '<uuid>' را اجرا می‌کند
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['products','parties','warehouses','accounts','invoices','payments','cheques','transfers','orders','proformas','journals','sync_ops','sync_conflicts','audit_log','backups'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY tenant ON %I USING (company_id = NULLIF(current_setting(''app.company_id'',true),'''')::uuid) WITH CHECK (company_id = NULLIF(current_setting(''app.company_id'',true),'''')::uuid)',t);
 END LOOP; END $$;
-- نکته: نقش اتصال برنامه نباید owner جدول‌ها یا superuser باشد، وگرنه RLS دور زده می‌شود.
