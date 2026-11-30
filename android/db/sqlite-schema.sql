-- حساب‌کده — ساختار SQLite اندروید (نسخه ۱). مبالغ فاکتور/چک/پرداخت در واحد ورودی برنامه (تومان)؛ مبالغ دفتر کل به ریال.
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT NOT NULL, h TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, uuid TEXT UNIQUE NOT NULL, code TEXT, name TEXT NOT NULL, unit TEXT, min_stock REAL DEFAULT 0, sell_price REAL DEFAULT 0, data TEXT NOT NULL, h TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS parties(id TEXT PRIMARY KEY, uuid TEXT UNIQUE NOT NULL, type TEXT, name TEXT NOT NULL, data TEXT NOT NULL, h TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS invoices(id TEXT PRIMARY KEY, uuid TEXT UNIQUE NOT NULL, no INTEGER, type TEXT NOT NULL CHECK(type IN('buy','sell')), is_return INTEGER NOT NULL DEFAULT 0, inv_date TEXT, party_id TEXT, paid REAL DEFAULT 0, discount REAL DEFAULT 0, tax_rate REAL DEFAULT 0, data TEXT NOT NULL, h TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_inv_date ON invoices(inv_date);
CREATE INDEX IF NOT EXISTS ix_inv_party ON invoices(party_id);
CREATE TABLE IF NOT EXISTS invoice_items(invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE, line_no INTEGER NOT NULL, product_id TEXT, warehouse_id TEXT, qty REAL NOT NULL, price REAL NOT NULL, PRIMARY KEY(invoice_id,line_no));
CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY, uuid TEXT UNIQUE NOT NULL, party_id TEXT, amount REAL NOT NULL, pay_date TEXT, note TEXT, data TEXT NOT NULL, h TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cheques(id TEXT PRIMARY KEY, uuid TEXT UNIQUE NOT NULL, chq_type TEXT CHECK(chq_type IN('in','out')), chq_no TEXT, amount REAL NOT NULL, due_date TEXT, party_id TEXT, status TEXT, data TEXT NOT NULL, h TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_chq_due ON cheques(due_date);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, uuid TEXT UNIQUE NOT NULL, no INTEGER, party_id TEXT, ord_date TEXT, data TEXT NOT NULL, h TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS proformas(id TEXT PRIMARY KEY, uuid TEXT UNIQUE NOT NULL, no INTEGER, party_id TEXT, pf_date TEXT, data TEXT NOT NULL, h TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS transfers(id TEXT PRIMARY KEY, uuid TEXT UNIQUE NOT NULL, no INTEGER, from_wh TEXT, to_wh TEXT, tr_date TEXT, data TEXT NOT NULL, h TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS warehouses(id TEXT PRIMARY KEY, uuid TEXT UNIQUE NOT NULL, code TEXT, name TEXT NOT NULL, active INTEGER DEFAULT 1, is_default INTEGER DEFAULT 0, data TEXT NOT NULL, h TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, uuid TEXT UNIQUE NOT NULL, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, nature TEXT CHECK(nature IN('debit','credit')), level INTEGER, parent_code TEXT, party_id TEXT, active INTEGER DEFAULT 1, is_system INTEGER DEFAULT 0, data TEXT NOT NULL, h TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS journals(id TEXT PRIMARY KEY, uuid TEXT UNIQUE NOT NULL, no INTEGER, j_date TEXT, status TEXT, is_auto INTEGER DEFAULT 0, src_key TEXT, description TEXT, data TEXT NOT NULL, h TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_j_date ON journals(j_date);
CREATE INDEX IF NOT EXISTS ix_j_key ON journals(src_key);
CREATE TABLE IF NOT EXISTS journal_lines(journal_id TEXT NOT NULL REFERENCES journals(id) ON DELETE CASCADE, line_no INTEGER NOT NULL, account_id TEXT NOT NULL, debit INTEGER NOT NULL DEFAULT 0 CHECK(debit>=0), credit INTEGER NOT NULL DEFAULT 0 CHECK(credit>=0), PRIMARY KEY(journal_id,line_no));
CREATE INDEX IF NOT EXISTS ix_jl_acc ON journal_lines(account_id);
CREATE VIEW IF NOT EXISTS v_journal_balance AS SELECT j.id, j.no, SUM(l.debit) AS debit, SUM(l.credit) AS credit FROM journals j JOIN journal_lines l ON l.journal_id=j.id GROUP BY j.id;
-- صف Outbox برای همگام‌سازی آینده؛ op_id کلید یکتای جلوگیری از ثبت تکراری در سرور است
CREATE TABLE IF NOT EXISTS outbox(seq INTEGER PRIMARY KEY AUTOINCREMENT, op_id TEXT UNIQUE NOT NULL, device_id TEXT NOT NULL, entity TEXT NOT NULL, entity_id TEXT NOT NULL, op TEXT NOT NULL CHECK(op IN('upsert','delete')), payload TEXT, base_version INTEGER, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', tries INTEGER NOT NULL DEFAULT 0, last_error TEXT);
CREATE INDEX IF NOT EXISTS ix_outbox_status ON outbox(status,seq);
PRAGMA user_version=1;
