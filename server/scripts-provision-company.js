/* Admin-only CLI. Create the database/user in cPanel first, then run this script over SSH.
   Required env: DATABASE_URL (control DB), TENANT_DB_ENCRYPTION_KEY (base64-encoded 32-byte key),
   COMPANY_NAME, COMPANY_USERNAME, COMPANY_PASSWORD, TENANT_DATABASE_URL.
   No public API can create a company or database. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Pool } = require('pg');

function fail(message) { console.error(message); process.exitCode = 1; }
function hashPassword(password) {
  if (password.length < 8) throw new Error('رمز ورود شرکت باید حداقل ۸ نویسه باشد.');
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 });
  return 'scrypt$16384$' + salt.toString('base64') + '$' + hash.toString('base64');
}
function encryptUrl(value, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv.toString('base64'), cipher.getAuthTag().toString('base64'), encrypted.toString('base64')].join(':');
}
async function main() {
  const required = ['DATABASE_URL','TENANT_DB_ENCRYPTION_KEY','COMPANY_NAME','COMPANY_USERNAME','COMPANY_PASSWORD','TENANT_DATABASE_URL'];
  for (const key of required) if (!process.env[key]) throw new Error('متغیر محیطی تنظیم نشده: ' + key);
  const key = Buffer.from(process.env.TENANT_DB_ENCRYPTION_KEY, 'base64');
  if (key.length !== 32) throw new Error('TENANT_DB_ENCRYPTION_KEY باید کلید base64 با ۳۲ بایت باشد.');
  const companyName = process.env.COMPANY_NAME.trim();
  const username = process.env.COMPANY_USERNAME.trim().toLowerCase();
  const password = process.env.COMPANY_PASSWORD;
  const tenantUrl = process.env.TENANT_DATABASE_URL.trim();
  if (!companyName || !/^[a-z0-9._-]{3,64}$/.test(username)) throw new Error('نام شرکت یا نام کاربری معتبر نیست.');
  if (password.length < 8) throw new Error('رمز ورود شرکت باید حداقل ۸ نویسه باشد.');
  let control, tenant, controlClient, tenantClient;
  try {
    control = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
    tenant = new Pool({ connectionString: tenantUrl, max: 1 });
    const sql = fs.readFileSync(path.join(__dirname, 'db', '000-control-plane.sql'), 'utf8');
    await control.query(sql);
    const exists = await control.query('SELECT 1 FROM users WHERE lower(username)=lower($1)', [username]);
    if (exists.rowCount) throw new Error('این نام کاربری قبلاً برای یک شرکت ثبت شده است.');
    const check = await tenant.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname='public' AND tablename NOT LIKE 'pg_%' AND tablename NOT LIKE 'sql_%'");
    if (check.rows[0].n !== 0) throw new Error('پایگاه شرکت خالی نیست؛ برای جلوگیری از حذف یا تداخل، عملیات متوقف شد.');
    const schema = fs.readFileSync(path.join(__dirname, 'db', '001-schema.sql'), 'utf8');
    const sync = fs.readFileSync(path.join(__dirname, 'db', '002-sync-store.sql'), 'utf8');
    const companyId = crypto.randomUUID();
    const userId = crypto.randomUUID();
    tenantClient = await tenant.connect();
    await tenantClient.query('BEGIN');
    try {
      await tenantClient.query(schema);
      await tenantClient.query(sync);
      await tenantClient.query('INSERT INTO companies(id,name) VALUES($1,$2)', [companyId, companyName]);
      await tenantClient.query('COMMIT');
    } catch (e) { await tenantClient.query('ROLLBACK'); throw e; }
    controlClient = await control.connect();
    await controlClient.query('BEGIN');
    try {
      await controlClient.query('INSERT INTO companies(id,name,db_url_enc) VALUES($1,$2,$3)', [companyId, companyName, encryptUrl(tenantUrl, key)]);
      await controlClient.query('INSERT INTO users(id,company_id,username,password_hash,role) VALUES($1,$2,$3,$4,$5)', [userId, companyId, username, hashPassword(password), 'owner']);
      await controlClient.query('COMMIT');
    } catch (e) { await controlClient.query('ROLLBACK'); throw e; }
    console.log('شرکت با موفقیت ایجاد شد.');
    console.log('نام شرکت: ' + companyName);
    console.log('نام کاربری اتصال: ' + username);
    console.log('شناسه شرکت: ' + companyId);
    console.log('رمز عبور فقط در زمان اجرا دریافت شد و ذخیره خام نشد.');
  } finally {
    if (tenantClient) tenantClient.release();
    if (controlClient) controlClient.release();
    if (tenant) await tenant.end().catch(() => {});
    if (control) await control.end().catch(() => {});
  }
}
main().catch(e => fail('خطا: ' + (e && e.message ? e.message : String(e))));
