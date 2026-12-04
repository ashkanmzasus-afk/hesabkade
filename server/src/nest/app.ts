import { NestFactory } from '@nestjs/core';
import { Module, Controller, Post, Get, Body, Query, Req, UseGuards, CanActivate, ExecutionContext, UnauthorizedException, Injectable, HttpException, ValidationPipe } from '@nestjs/common';
import { Pool } from 'pg';
import nodemailer from 'nodemailer';
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'crypto';
import { hashPassword, signToken, verifyToken } from '../core/auth';
import { SyncEngine } from '../core/sync-engine';
import { PgRepo } from './pg-repo';
import { Op } from '../core/types';

const SECRET = process.env.JWT_SECRET || ''; // ≥۳۲ نویسه؛ بدون آن سرور بالا نمی‌آید
if (SECRET.length < 32) throw new Error('JWT_SECRET تنظیم نشده یا کوتاه است');
const pool = new Pool({ connectionString: process.env.DATABASE_URL }); // نقش اتصال: غیر owner و غیر superuser (برای RLS)

@Injectable() class JwtGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest(); const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    const c = m && verifyToken(m[1], SECRET); if (!c) throw new UnauthorizedException(); req.auth = c; return true;
  }
}
const otpAttempts = new Map<string, number>();
const OTP_SECRET = process.env.OTP_SECRET || SECRET;
if (OTP_SECRET.length < 32) throw new Error('OTP_SECRET باید حداقل ۳۲ نویسه باشد');
const emailTransport = () => {
  const host = process.env.SMTP_HOST, user = process.env.SMTP_USER, pass = process.env.SMTP_PASS;
  if (!host || !user || !pass || !process.env.SMTP_FROM) throw new HttpException('ارسال ایمیل روی سرور پیکربندی نشده است؛ تنظیمات SMTP لازم است', 503);
  return nodemailer.createTransport({host, port: +(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === 'true', auth: {user, pass}});
};
const otpHash = (email: string, code: string) => createHmac('sha256', OTP_SECRET).update(email + ':' + code).digest();
@Controller('auth') class EmailAuthController {
  @Post('request-code') async requestCode(@Body() b: {email:string}, @Req() req: any) {
    const email = String(b?.email || '').trim().toLowerCase();
    if (!/^[a-z0-9._%+-]+@gmail\.com$/.test(email)) throw new HttpException('فقط نشانی معتبر Gmail پذیرفته می‌شود', 400);
    const key = String(req.ip || 'unknown') + ':' + email, last = otpAttempts.get(key) || 0;
    if (Date.now() - last < 60_000) throw new HttpException('برای ارسال کد جدید ۶۰ ثانیه صبر کنید', 429);
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const hash = otpHash(email, code);
    const saved = await pool.query(
      `INSERT INTO email_verifications(email,code_hash,expires_at,attempts,last_sent)
       VALUES($1,$2,now()+interval '10 minutes',0,now())
       ON CONFLICT(email) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at,attempts=0,last_sent=now(),consumed_at=NULL
       WHERE email_verifications.last_sent < now()-interval '60 seconds' RETURNING email`,
      [email, hash]
    );
    if (!saved.rowCount) throw new HttpException('برای ارسال کد جدید ۶۰ ثانیه صبر کنید', 429);
    try {
      await emailTransport().sendMail({from:process.env.SMTP_FROM,to:email,subject:'کد تأیید حساب‌کده',text:`کد تأیید حساب‌کده: ${code}\nاین کد تا ۱۰ دقیقه معتبر است. اگر شما درخواست نداده‌اید، این پیام را نادیده بگیرید.`});
    } catch (e) {
      await pool.query('DELETE FROM email_verifications WHERE email=$1',[email]);
      throw new HttpException('ارسال ایمیل انجام نشد؛ تنظیمات SMTP سرور را بررسی کنید', 503);
    }
    otpAttempts.set(key, Date.now());
    return {ok:true,expires_in:600};
  }
  @Post('verify-code') async verifyCode(@Body() b: {email:string;code:string;device_id?:string}) {
    const email = String(b?.email || '').trim().toLowerCase(), code = String(b?.code || '').trim();
    if (!/^[a-z0-9._%+-]+@gmail\.com$/.test(email) || !/^\d{6}$/.test(code)) throw new HttpException('نشانی Gmail یا کد تأیید نامعتبر است', 400);
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const q = await c.query('SELECT code_hash,expires_at,attempts,consumed_at FROM email_verifications WHERE email=$1 FOR UPDATE',[email]);
      const v = q.rows[0];
      if (!v || v.consumed_at || new Date(v.expires_at).getTime() < Date.now() || v.attempts >= 5) throw new UnauthorizedException('کد تأیید نامعتبر یا منقضی شده است');
      const expected = Buffer.from(v.code_hash), actual = otpHash(email,code);
      if (expected.length !== actual.length || !timingSafeEqual(expected,actual)) {
        await c.query('UPDATE email_verifications SET attempts=attempts+1 WHERE email=$1',[email]);
        await c.query('COMMIT');
        throw new UnauthorizedException('کد تأیید اشتباه است');
      }
      let u = await c.query('SELECT id,active FROM users WHERE email=$1',[email]);
      let userId: string, companyId: string;
      if (!u.rows[0]) {
        const username = 'gmail:' + email;
        const passwordHash = hashPassword(randomBytes(32).toString('hex'));
        const created = await c.query('INSERT INTO users(username,password_hash,email,full_name) VALUES($1,$2,$3,$4) RETURNING id',[username,passwordHash,email,email.split('@')[0]]);
        userId = created.rows[0].id;
        const co = await c.query('INSERT INTO companies(name) VALUES($1) RETURNING id',['حساب شخصی ' + email]);
        companyId = co.rows[0].id;
        await c.query("INSERT INTO memberships(company_id,user_id,role) VALUES($1,$2,'owner')",[companyId,userId]);
      } else {
        if (!u.rows[0].active) throw new UnauthorizedException('این حساب غیرفعال است');
        userId = u.rows[0].id;
        const ms = await c.query('SELECT company_id,role FROM memberships WHERE user_id=$1 ORDER BY company_id LIMIT 1',[userId]);
        if (!ms.rows[0]) {
          const co = await c.query('INSERT INTO companies(name) VALUES($1) RETURNING id',['حساب شخصی ' + email]);
          companyId = co.rows[0].id;
          await c.query("INSERT INTO memberships(company_id,user_id,role) VALUES($1,$2,'owner')",[companyId,userId]);
        } else companyId = ms.rows[0].company_id;
      }
      await c.query('UPDATE email_verifications SET consumed_at=now() WHERE email=$1',[email]);
      const ms = await c.query('SELECT role FROM memberships WHERE user_id=$1 AND company_id=$2',[userId,companyId]);
      await c.query('COMMIT');
      return {token:signToken({sub:userId,company:companyId,role:ms.rows[0].role},SECRET,3600),role:ms.rows[0].role,email};
    } catch (e) { try { await c.query('ROLLBACK'); } catch {} throw e; }
    finally { c.release(); }
  }
}

@Controller('sync') @UseGuards(JwtGuard) class SyncController {
  private async withRepo<T>(req: any, fn: (e: SyncEngine, c: any) => Promise<T>) {
    const c = await pool.connect(); const { company, sub } = req.auth;
    try { await PgRepo.begin(c, company); const r = await fn(new SyncEngine(new PgRepo(c, company, sub)), c); await c.query('COMMIT'); return r; }
    catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  }
  @Post('push') push(@Body() b: { ops: Op[] }, @Req() req: any) {
    if (!Array.isArray(b?.ops) || b.ops.length > 200) throw new HttpException('حداکثر ۲۰۰ عملیات در هر درخواست', 400);
    return this.withRepo(req, async (e, c) => {
      const results = await e.push(b.ops, req.auth.role);
      for (const r of results) if (r.status === 'applied') { const o = b.ops.find(x => x.op_id === r.op_id)!; await c.query('INSERT INTO audit_log(company_id,user_id,action,entity,after) VALUES($1,$2,$3,$4,$5)', [req.auth.company, req.auth.sub, 'sync.' + o.op, o.entity + '/' + o.entity_id, o.payload]); }
      return { results };
    });
  }
  @Get('pull') pull(@Query('since') since: string, @Query('limit') limit: string, @Req() req: any) { return this.withRepo(req, e => e.pull(+since || 0, +limit || 500)); }
  @Post('conflicts/resolve') resolveConflict(@Body() b: {op_id:string}, @Req() req: any) {
    if (!b?.op_id) throw new HttpException('شناسه تعارض لازم است', 400);
    return this.withRepo(req, async (_e, c) => {
      const r = await c.query("UPDATE sync_conflicts SET status='resolved' WHERE company_id=$1 AND op_id=$2 AND status='open'", [req.auth.company, b.op_id]);
      return {ok:true,resolved:r.rowCount || 0};
    });
  }
}
@Module({ controllers: [EmailAuthController, SyncController], providers: [JwtGuard] }) class AppModule {}
async function main() {
  const app = await NestFactory.create(AppModule); app.setGlobalPrefix('api/v1'); app.useGlobalPipes(new ValidationPipe());
  app.enableCors({ origin: (process.env.CORS_ORIGINS || '').split(',').filter(Boolean) }); // فقط مبدأهای مجاز
  app.getHttpAdapter().getInstance().set('trust proxy', 1); await app.listen(+(process.env.PORT || 3000), '0.0.0.0'); // در Docker؛ دسترسی عمومی فقط از طریق reverse proxy و HTTPS
}
main();
