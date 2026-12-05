import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Module, Controller, Post, Get, Body, Query, Req, UseGuards, CanActivate, ExecutionContext, UnauthorizedException, Injectable, HttpException, ValidationPipe } from '@nestjs/common';
import { Pool } from 'pg';
import { createDecipheriv } from 'crypto';
import { hashPassword, verifyPassword, signToken, verifyToken, afterFailedLogin, isLocked } from '../core/auth';
import { SyncEngine } from '../core/sync-engine';
import { PgRepo } from './pg-repo';
import { Op } from '../core/types';

const SECRET = process.env.JWT_SECRET || '';
if (SECRET.length < 32) throw new Error('JWT_SECRET تنظیم نشده یا کوتاه است');
const ENC_KEY = Buffer.from(process.env.TENANT_DB_ENCRYPTION_KEY || '', 'base64');
if (ENC_KEY.length !== 32) throw new Error('TENANT_DB_ENCRYPTION_KEY باید کلید base64 با ۳۲ بایت باشد');
const controlPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
const tenantPools = new Map<string, Pool>();
const attempts = new Map<string, { n: number; t: number }>();
const requestAttempts = new Map<string, { n: number; t: number }>();
const fakeHash = 'scrypt$16384$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

function decryptDatabaseUrl(value: string): string {
  const parts = String(value || '').split(':');
  if (parts.length !== 3) throw new Error('اطلاعات اتصال پایگاه شرکت خراب است');
  const iv = Buffer.from(parts[0], 'base64');
  const tag = Buffer.from(parts[1], 'base64');
  const data = Buffer.from(parts[2], 'base64');
  const decipher = createDecipheriv('aes-256-gcm', ENC_KEY, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}
async function getTenantPool(companyId: string): Promise<Pool> {
  const r = await controlPool.query('SELECT db_url_enc,active FROM companies WHERE id=$1', [companyId]);
  const company = r.rows[0];
  if (!company || !company.active) throw new UnauthorizedException('شرکت غیرفعال است یا دسترسی ندارد');
  let p = tenantPools.get(companyId);
  if (!p) {
    p = new Pool({ connectionString: decryptDatabaseUrl(company.db_url_enc), max: 10, idleTimeoutMillis: 30000 });
    tenantPools.set(companyId, p);
  }
  return p;
}
function allowRequest(map: Map<string, { n: number; t: number }>, key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const a = map.get(key) || { n: 0, t: now };
  if (now - a.t > windowMs) { a.n = 0; a.t = now; }
  a.n++;
  map.set(key, a);
  return a.n <= max;
}
function clean(value: unknown, max: number): string {
  return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

@Injectable() class JwtGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const authorization = String(req.headers.authorization || req.get?.('authorization') || '').trim();
    const m = /^Bearer\s+([^\s]+)$/i.exec(authorization);
    let c: any = null;
    try { c = m && verifyToken(m[1], SECRET); } catch (_) { c = null; }
    if (!c || !c.sub || !c.company || !c.role) throw new UnauthorizedException();
    req.auth = c;
    return true;
  }
}

@Controller('auth') class AuthController {
  @Post('login') async login(@Body() b: { username: string; password: string }, @Req() req: any) {
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
    if (!allowRequest(attempts, ip, 20, 60000)) throw new HttpException('تعداد تلاش زیاد است؛ کمی بعد دوباره امتحان کنید', 429);
    const username = clean(b?.username, 64).toLowerCase();
    const password = String(b?.password || '');
    const r = await controlPool.query(
      'SELECT u.id,u.company_id,u.password_hash,u.failed_logins,u.locked_until,u.active,u.role,c.active AS company_active FROM users u JOIN companies c ON c.id=u.company_id WHERE lower(u.username)=lower($1) LIMIT 1',
      [username]
    );
    const u = r.rows[0];
    if (!u || !u.active || !u.company_active) {
      verifyPassword(password, fakeHash);
      throw new UnauthorizedException('نام کاربری یا رمز عبور اشتباه است');
    }
    if (isLocked(u.locked_until)) throw new HttpException('حساب موقتاً قفل است؛ ۱۵ دقیقه بعد تلاش کنید', 423);
    if (!verifyPassword(password, u.password_hash)) {
      const f = afterFailedLogin(u.failed_logins);
      await controlPool.query('UPDATE users SET failed_logins=$2,locked_until=$3 WHERE id=$1', [u.id, f.failed, f.lockedUntil]);
      throw new UnauthorizedException('نام کاربری یا رمز عبور اشتباه است');
    }
    const tenant = await getTenantPool(u.company_id);
    await tenant.query('SELECT 1');
    await controlPool.query('UPDATE users SET failed_logins=0,locked_until=NULL WHERE id=$1', [u.id]);
    return { token: signToken({ sub: u.id, company: u.company_id, role: u.role }, SECRET, 3600), role: u.role };
  }
}

@Controller('hosting-requests') class HostingRequestController {
  @Post() async submit(@Body() b: any, @Req() req: any) {
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
    if (!allowRequest(requestAttempts, ip, 3, 10 * 60 * 1000)) throw new HttpException('تعداد درخواست‌ها زیاد است؛ بعداً دوباره تلاش کنید', 429);
    if (clean(b?.website, 200)) return { ok: true, message: 'درخواست دریافت شد' };
    const companyName = clean(b?.companyName, 120);
    const fullName = clean(b?.fullName, 120);
    const phone = clean(b?.phone, 30);
    const email = clean(b?.email, 160).toLowerCase();
    const description = clean(b?.description, 2000);
    if (companyName.length < 2 || fullName.length < 2 || phone.length < 6 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new HttpException('لطفاً نام شرکت، نام درخواست‌کننده، شماره تماس و ایمیل معتبر را وارد کنید', 400);
    }
    if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
      throw new HttpException('سامانه ارسال درخواست هنوز روی سرور تنظیم نشده است', 503);
    }
    const nodemailer = require('nodemailer');
    const port = Number(process.env.SMTP_PORT || 587);
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    });
    const text = [
      'درخواست اتصال هاست حساب‌کده',
      '',
      'نام شرکت: ' + companyName,
      'نام درخواست‌کننده: ' + fullName,
      'شماره تماس: ' + phone,
      'ایمیل: ' + email,
      'توضیحات: ' + (description || '—'),
      '',
      'IP درخواست: ' + ip
    ].join('\n');
    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: 'heesabkade@gmail.com',
      replyTo: email,
      subject: 'درخواست اتصال هاست حساب‌کده - ' + companyName,
      text
    });
    return { ok: true, message: 'درخواست شما برای حساب‌کده ارسال شد' };
  }
}

@Controller('sync') @UseGuards(JwtGuard) class SyncController {
  private async withRepo<T>(req: any, fn: (e: SyncEngine, c: any) => Promise<T>) {
    const company = String(req.auth.company);
    const p = await getTenantPool(company);
    const c = await p.connect();
    const { sub } = req.auth;
    try {
      await PgRepo.begin(c, company);
      const r = await fn(new SyncEngine(new PgRepo(c, company, sub)), c);
      await c.query('COMMIT');
      return r;
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    } finally { c.release(); }
  }
  @Post('push') push(@Body() b: { ops: Op[] }, @Req() req: any) {
    if (!Array.isArray(b?.ops) || b.ops.length > 200) throw new HttpException('حداکثر ۲۰۰ عملیات در هر درخواست', 400);
    return this.withRepo(req, async (e, c) => {
      const results = await e.push(b.ops, req.auth.role);
      for (const r of results) if (r.status === 'applied') {
        const o = b.ops.find(x => x.op_id === r.op_id)!;
        await c.query('INSERT INTO audit_log(company_id,user_id,action,entity,after) VALUES($1,$2,$3,$4,$5)', [req.auth.company, req.auth.sub, 'sync.' + o.op, o.entity + '/' + o.entity_id, o.payload]);
      }
      return { results };
    });
  }
  @Get('pull') pull(@Query('since') since: string, @Query('limit') limit: string, @Req() req: any) {
    return this.withRepo(req, e => e.pull(+since || 0, +limit || 500));
  }
}

@Module({ controllers: [AuthController, HostingRequestController, SyncController], providers: [JwtGuard] }) class AppModule {}
async function main() {
  await controlPool.query('SELECT id FROM companies LIMIT 0');
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe());
  app.enableCors({ origin: (process.env.CORS_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean) });
  app.set('trust proxy', 1);
  app.enableShutdownHooks();
  await app.listen(+(process.env.PORT || 3000), '127.0.0.1');
}
main().catch(e => { console.error('راه‌اندازی API حساب‌کده ناموفق بود:', e); process.exit(1); });
