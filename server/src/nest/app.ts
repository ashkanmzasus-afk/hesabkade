import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Module, Controller, Post, Get, Body, Query, Req, UseGuards, CanActivate, ExecutionContext, UnauthorizedException, Injectable, HttpException, ValidationPipe } from '@nestjs/common';
import { Pool } from 'pg';
import { hashPassword, verifyPassword, signToken, verifyToken, afterFailedLogin, isLocked } from '../core/auth';
import { SyncEngine } from '../core/sync-engine';
import { PgRepo } from './pg-repo';
import { Op } from '../core/types';

const SECRET = process.env.JWT_SECRET || ''; // ≥۳۲ نویسه؛ بدون آن سرور بالا نمی‌آید
if (SECRET.length < 32) throw new Error('JWT_SECRET تنظیم نشده یا کوتاه است');
const DATABASE_URL = process.env.DATABASE_URL || process.env.APP_DATABASE_URL || ''; // سازگاری با نام متغیر قدیمی هاست
if (!DATABASE_URL) throw new Error('DATABASE_URL یا APP_DATABASE_URL تنظیم نشده است');
const pool = new Pool({ connectionString: DATABASE_URL }); // نقش اتصال: غیر owner و غیر superuser (برای RLS)

@Injectable() class JwtGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest(); const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    const c = m && verifyToken(m[1], SECRET); if (!c) throw new UnauthorizedException(); req.auth = c; return true;
  }
}
const attempts = new Map<string, { n: number; t: number }>(); // محدودیت ساده نرخ ورود بر اساس IP؛ در تولید از Redis/nginx limit_req استفاده کنید

@Controller('auth') class AuthController {
  @Post('login') async login(@Body() b: { username: string; password: string; company?: string }, @Req() req: any) {
    const ip = req.ip, a = attempts.get(ip) || { n: 0, t: Date.now() }; if (Date.now() - a.t > 60000) { a.n = 0; a.t = Date.now(); } if (++a.n > 20) throw new HttpException('تعداد تلاش زیاد است', 429); attempts.set(ip, a);
    const r = await pool.query('SELECT id,password_hash,failed_logins,locked_until,active FROM users WHERE username=$1', [String(b.username || '')]);
    const u = r.rows[0];
    if (!u || !u.active) { verifyPassword(String(b.password || ''), 'scrypt$16384$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='); throw new UnauthorizedException('نام کاربری یا رمز اشتباه است'); }
    if (isLocked(u.locked_until)) throw new HttpException('حساب موقتاً قفل است', 423);
    if (!verifyPassword(String(b.password || ''), u.password_hash)) { const f = afterFailedLogin(u.failed_logins); await pool.query('UPDATE users SET failed_logins=$2,locked_until=$3 WHERE id=$1', [u.id, f.failed, f.lockedUntil]); throw new UnauthorizedException('نام کاربری یا رمز اشتباه است'); }
    await pool.query('UPDATE users SET failed_logins=0,locked_until=NULL WHERE id=$1', [u.id]);
    const ms = await pool.query('SELECT company_id,role FROM memberships WHERE user_id=$1 AND ($2::uuid IS NULL OR company_id=$2)', [u.id, b.company || null]);
    if (!ms.rows[0]) throw new UnauthorizedException('به هیچ شرکتی دسترسی ندارید');
    return { token: signToken({ sub: u.id, company: ms.rows[0].company_id, role: ms.rows[0].role }, SECRET, 3600), role: ms.rows[0].role };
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
}
@Module({ controllers: [AuthController, SyncController], providers: [JwtGuard] }) class AppModule {}
async function main() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule); app.setGlobalPrefix('api/v1'); app.useGlobalPipes(new ValidationPipe());
  app.enableCors({ origin: (process.env.CORS_ORIGINS || '').split(',').filter(Boolean) }); // فقط مبدأهای مجاز
  app.set('trust proxy', 1); await app.listen(+(process.env.PORT || 3000), '127.0.0.1'); // پشت nginx با HTTPS
}
main();
