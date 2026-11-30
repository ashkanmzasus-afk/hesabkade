-- نقش اتصال برنامه: نه superuser و نه owner جدول‌ها، تا RLS دور زده نشود. رمز را عوض کنید.
CREATE ROLE hesabkade_app LOGIN PASSWORD 'CHANGE_ME';
GRANT USAGE ON SCHEMA public TO hesabkade_app;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO hesabkade_app;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO hesabkade_app;
