import { scryptSync, randomBytes, timingSafeEqual, createHmac } from 'crypto';
import { Role } from './types';
const N = 16384, R = 8, P = 1;
export function hashPassword(pw: string): string {
  if (pw.length < 8) throw new Error('رمز عبور باید حداقل ۸ نویسه باشد');
  const salt = randomBytes(16);
  const h = scryptSync(pw, salt, 32, { N, r: R, p: P });
  return `scrypt$${N}$${salt.toString('base64')}$${h.toString('base64')}`;
}
export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, n, salt, hash] = stored.split('$');
  if (alg !== 'scrypt' || n !== String(N) || !salt || !hash) return false;
  const h = scryptSync(pw, Buffer.from(salt, 'base64'), 32, { N: +n, r: R, p: P });
  const exp = Buffer.from(hash, 'base64');
  return exp.length === h.length && timingSafeEqual(exp, h);
}
export const MAX_FAILS = 5, LOCK_MS = 15 * 60_000;
export function afterFailedLogin(failed: number, now = Date.now()) { failed++; return { failed, lockedUntil: failed >= MAX_FAILS ? new Date(now + LOCK_MS) : null }; }
export function isLocked(lockedUntil: Date | null, now = Date.now()) { return !!lockedUntil && lockedUntil.getTime() > now; }
const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');
export function signToken(claims: { sub: string; company: string; role: Role }, secret: string, ttlSec = 3600, now = Date.now()): string {
  if (!secret || secret.length < 32) throw new Error('JWT secret باید حداقل ۳۲ نویسه باشد');
  const body = b64(JSON.stringify({ ...claims, exp: Math.floor(now / 1000) + ttlSec }));
  const head = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  return `${head}.${body}.${b64(createHmac('sha256', secret).update(`${head}.${body}`).digest())}`;
}
export function verifyToken(t: string, secret: string, now = Date.now()): { sub: string; company: string; role: Role } | null {
  const [h, b, s] = t.split('.');
  if (!h || !b || !s) return null;
  const sig = createHmac('sha256', secret).update(`${h}.${b}`).digest();
  const got = Buffer.from(s, 'base64url');
  if (got.length !== sig.length || !timingSafeEqual(got, sig)) return null;
  const c = JSON.parse(Buffer.from(b, 'base64url').toString());
  return c.exp * 1000 > now ? c : null;
}
const W: Record<Role, string[] | '*'> = {
  owner: '*', accountant: '*', viewer: [],
  sales: ['invoices', 'payments', 'parties', 'proformas', 'orders', 'cheques'],
  warehouse: ['products', 'transfers', 'warehouses'],
};
export const canWrite = (role: Role, entity: string) => W[role] === '*' || (W[role] as string[]).includes(entity);
