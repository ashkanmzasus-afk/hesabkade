-- احراز هویت اختیاری با کد یک‌بارمصرف Gmail؛ هیچ داده حسابداری در Google Drive ذخیره نمی‌شود.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email text;
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_email ON users(lower(email)) WHERE email IS NOT NULL;
CREATE TABLE IF NOT EXISTS email_verifications (
  email text PRIMARY KEY,
  code_hash bytea NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_sent timestamptz NOT NULL DEFAULT now(),
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON email_verifications FROM PUBLIC;

GRANT SELECT,INSERT,UPDATE,DELETE ON email_verifications TO hesabkade_app;
