
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import {
  Module, Controller, Post, Get, Body, Query, Req, UseGuards,
  CanActivate, ExecutionContext, UnauthorizedException,
  Injectable, HttpException, ValidationPipe
} from '@nestjs/common';
import { Pool } from 'pg';
import { randomBytes, randomUUID, createHmac, timingSafeEqual } from 'crypto';
import {
  hashPassword, verifyPassword, signToken, verifyToken,
  afterFailedLogin, isLocked
} from '../core/auth';
import { SyncEngine } from '../core/sync-engine';
import { PgRepo } from './pg-repo';
import { Op } from '../core/types';

const SECRET = process.env.JWT_SECRET || '';
if (SECRET.length < 32) throw new Error('JWT_SECRET تنظیم نشده یا کوتاه است');

const DATABASE_URL = process.env.DATABASE_URL || process.env.APP_DATABASE_URL || '';
if (!DATABASE_URL) throw new Error('DATABASE_URL تنظیم نشده است');

const BOOTSTRAP_SECRET = process.env.ADMIN_BOOTSTRAP_SECRET || '';
const pool = new Pool({ connectionString: DATABASE_URL });

function adminToken(id: string): string {
  const head = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify({
    sub: id, type: 'platform_admin', exp: Math.floor(Date.now() / 1000) + 3600
  })).toString('base64url');
  const sig = createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

function verifyAdminToken(token: string): { sub: string } | null {
  try {
    const [head, body, signature] = token.split('.');
    if (!head || !body || !signature) return null;

    const expected = createHmac('sha256', SECRET)
      .update(`${head}.${body}`).digest();
    const received = Buffer.from(signature, 'base64url');

    if (received.length !== expected.length ||
        !timingSafeEqual(received, expected)) return null;

    const claims = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (claims.type !== 'platform_admin' ||
        !claims.sub ||
        claims.exp * 1000 <= Date.now()) return null;

    return { sub: claims.sub };
  } catch {
    return null;
  }
}

@Injectable()
class JwtGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const match = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    const claims = match && verifyToken(match[1], SECRET);

    if (!claims || (claims as any).type === 'platform_admin') {
      throw new UnauthorizedException();
    }

    req.auth = claims;
    return true;
  }
}

@Injectable()
class AdminGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const match = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    const claims = match && verifyAdminToken(match[1]);

    if (!claims) throw new UnauthorizedException();
    req.admin = claims;
    return true;
  }
}

const attempts = new Map<string, { n: number; t: number }>();

@Controller('auth')
class AuthController {
  @Post('admin/bootstrap')
  async bootstrap(@Body() b: any) {
    if (!BOOTSTRAP_SECRET || !b?.bootstrap_secret) {
      throw new UnauthorizedException();
    }

    const expected = Buffer.from(BOOTSTRAP_SECRET);
    const received = Buffer.from(String(b.bootstrap_secret));
    if (expected.length !== received.length ||
        !timingSafeEqual(expected, received)) {
      throw new UnauthorizedException();
    }

    const username = String(b.username || '').trim();
    const password = String(b.password || '');

    if (!username || password.length < 8) {
      throw new HttpException('نام کاربری و رمز حداقل ۸ نویسه‌ای لازم است', 400);
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const existing = await client.query(
        'SELECT id FROM platform_admins LIMIT 1'
      );
      if (existing.rows.length) {
        throw new HttpException('مدیر کل قبلاً ساخته شده است', 409);
      }

      const id = randomUUID();
      await client.query(
        `INSERT INTO platform_admins
         (id, username, password_hash, active, failed_logins)
         VALUES ($1,$2,$3,TRUE,0)`,
        [id, username, hashPassword(password)]
      );

      await client.query('COMMIT');
      return { success: true, message: 'حساب مدیر کل ساخته شد' };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  @Post('admin/login')
  async adminLogin(@Body() b: any, @Req() req: any) {
    const ip = req.ip;
    const a = attempts.get(ip) || { n: 0, t: Date.now() };
    if (Date.now() - a.t > 60000) { a.n = 0; a.t = Date.now(); }
    if (++a.n > 20) throw new HttpException('تعداد تلاش زیاد است', 429);
    attempts.set(ip, a);

    const result = await pool.query(
      `SELECT id,password_hash,failed_logins,locked_until,active
       FROM platform_admins WHERE username=$1`,
      [String(b.username || '')]
    );

    const admin = result.rows[0];
    if (!admin || !admin.active) {
      throw new UnauthorizedException('نام کاربری یا رمز اشتباه است');
    }
    if (isLocked(admin.locked_until)) {
      throw new HttpException('حساب موقتاً قفل است', 423);
    }

    if (!verifyPassword(String(b.password || ''), admin.password_hash)) {
      const failed = afterFailedLogin(admin.failed_logins || 0);
      await pool.query(
        'UPDATE platform_admins SET failed_logins=$2,locked_until=$3 WHERE id=$1',
        [admin.id, failed.failed, failed.lockedUntil]
      );
      throw new UnauthorizedException('نام کاربری یا رمز اشتباه است');
    }

    await pool.query(
      'UPDATE platform_admins SET failed_logins=0,locked_until=NULL WHERE id=$1',
      [admin.id]
    );

    return { token: adminToken(admin.id), role: 'platform_admin' };
  }

  @Post('login')
  async login(@Body() b: any, @Req() req: any) {
    const ip = req.ip;
    const a = attempts.get(ip) || { n: 0, t: Date.now() };
    if (Date.now() - a.t > 60000) { a.n = 0; a.t = Date.now(); }
    if (++a.n > 20) throw new HttpException('تعداد تلاش زیاد است', 429);
    attempts.set(ip, a);

    const result = await pool.query(
      `SELECT id,password_hash,failed_logins,locked_until,active
       FROM users WHERE username=$1`,
      [String(b.username || '')]
    );

    const user = result.rows[0];
    if (!user || !user.active) {
      verifyPassword(
        String(b.password || ''),
        'scrypt$16384$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='
      );
      throw new UnauthorizedException('نام کاربری یا رمز اشتباه است');
    }

    if (isLocked(user.locked_until)) {
      throw new HttpException('حساب موقتاً قفل است', 423);
    }

    if (!verifyPassword(String(b.password || ''), user.password_hash)) {
      const failed = afterFailedLogin(user.failed_logins || 0);
      await pool.query(
        'UPDATE users SET failed_logins=$2,locked_until=$3 WHERE id=$1',
        [user.id, failed.failed, failed.lockedUntil]
      );
      throw new UnauthorizedException('نام کاربری یا رمز اشتباه است');
    }

    await pool.query(
      'UPDATE users SET failed_logins=0,locked_until=NULL WHERE id=$1',
      [user.id]
    );

    const memberships = await pool.query(
      `SELECT company_id,role FROM memberships
       WHERE user_id=$1 AND ($2::uuid IS NULL OR company_id=$2)`,
      [user.id, b.company || null]
    );

    if (!memberships.rows[0]) {
      throw new UnauthorizedException('به هیچ شرکتی دسترسی ندارید');
    }

    return {
      token: signToken({
        sub: user.id,
        company: memberships.rows[0].company_id,
        role: memberships.rows[0].role
      }, SECRET, 3600),
      role: memberships.rows[0].role
    };
  }
}

@Controller('admin/companies')
@UseGuards(AdminGuard)
class AdminController {
  @Get()
  async list() {
    const result = await pool.query(
      `SELECT c.id,c.name,c.created_at,
       COUNT(m.user_id)::int AS users_count
       FROM companies c
       LEFT JOIN memberships m ON m.company_id=c.id
       GROUP BY c.id ORDER BY c.created_at DESC`
    );
    return { companies: result.rows };
  }

  @Post()
  async create(@Body() b: any) {
    const name = String(b.name || '').trim();
    if (!name) throw new HttpException('نام شرکت الزامی است', 400);

    const client = await pool.connect();
    const companyId = randomUUID();
    const userId = randomUUID();
    const username = `co_${randomBytes(5).toString('hex')}`;
    const password = randomBytes(12).toString('base64url');

    try {
      await client.query('BEGIN');

      await client.query(
        'INSERT INTO companies (id,name) VALUES ($1,$2)',
        [companyId, name]
      );

      await client.query(
        `INSERT INTO users
         (id,username,password_hash,full_name,active)
         VALUES ($1,$2,$3,$4,TRUE)`,
        [userId, username, hashPassword(password), `${name} مدیر`]
      );

      await client.query(
        `INSERT INTO memberships (company_id,user_id,role)
         VALUES ($1,$2,'owner')`,
        [companyId, userId]
      );

      await client.query('COMMIT');

      return {
        success: true,
        company: { id: companyId, name },
        credentials: { username, password }
      };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
}

@Controller('sync')
@UseGuards(JwtGuard)
class SyncController {
  private async withRepo<T>(req: any, fn: (e: SyncEngine, c: any) => Promise<T>) {
    const client = await pool.connect();
    const { company, sub } = req.auth;

    try {
      await PgRepo.begin(client, company);
      const result = await fn(new SyncEngine(new PgRepo(client, company, sub)), client);
      await client.query('COMMIT');
      return result;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  @Post('push')
  push(@Body() b: { ops: Op[] }, @Req() req: any) {
    if (!Array.isArray(b?.ops) || b.ops.length > 200) {
      throw new HttpException('حداکثر ۲۰۰ عملیات در هر درخواست', 400);
    }

    return this.withRepo(req, async (engine, client) => {
      const results = await engine.push(b.ops, req.auth.role);

      for (const result of results) {
        if (result.status === 'applied') {
          const op = b.ops.find(x => x.op_id === result.op_id)!;
          await client.query(
            `INSERT INTO audit_log(company_id,user_id,action,entity,after)
             VALUES($1,$2,$3,$4,$5)`,
            [
              req.auth.company, req.auth.sub,
              'sync.' + op.op, op.entity + '/' + op.entity_id, op.payload
            ]
          );
        }
      }
      return { results };
    });
  }

  @Get('pull')
  pull(
    @Query('since') since: string,
    @Query('limit') limit: string,
    @Req() req: any
  ) {
    return this.withRepo(
      req,
      engine => engine.pull(+since || 0, +limit || 500)
    );
  }
}

@Module({
  controllers: [AuthController, AdminController, SyncController],
  providers: [JwtGuard, AdminGuard]
})
class AppModule {}

async function main() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe());
  app.enableCors({
    origin: (process.env.CORS_ORIGINS || '').split(',').filter(Boolean)
  });
  app.set('trust proxy', 1);
  await app.listen(+(process.env.PORT || 3000), '127.0.0.1');
}

main();
