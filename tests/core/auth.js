"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.canWrite = exports.LOCK_MS = exports.MAX_FAILS = void 0;
exports.hashPassword = hashPassword;
exports.verifyPassword = verifyPassword;
exports.afterFailedLogin = afterFailedLogin;
exports.isLocked = isLocked;
exports.signToken = signToken;
exports.verifyToken = verifyToken;
const crypto_1 = require("crypto");
const N = 16384, R = 8, P = 1;
function hashPassword(pw) {
    if (pw.length < 8)
        throw new Error('رمز عبور باید حداقل ۸ نویسه باشد');
    const salt = (0, crypto_1.randomBytes)(16);
    const h = (0, crypto_1.scryptSync)(pw, salt, 32, { N, r: R, p: P });
    return `scrypt$${N}$${salt.toString('base64')}$${h.toString('base64')}`;
}
function verifyPassword(pw, stored) {
    const [alg, n, salt, hash] = stored.split('$');
    if (alg !== 'scrypt')
        return false;
    const h = (0, crypto_1.scryptSync)(pw, Buffer.from(salt, 'base64'), 32, { N: +n, r: R, p: P });
    const exp = Buffer.from(hash, 'base64');
    return exp.length === h.length && (0, crypto_1.timingSafeEqual)(exp, h);
}
exports.MAX_FAILS = 5, exports.LOCK_MS = 15 * 60000;
function afterFailedLogin(failed, now = Date.now()) { failed++; return { failed, lockedUntil: failed >= exports.MAX_FAILS ? new Date(now + exports.LOCK_MS) : null }; }
function isLocked(lockedUntil, now = Date.now()) { return !!lockedUntil && lockedUntil.getTime() > now; }
const b64 = (b) => Buffer.from(b).toString('base64url');
function signToken(claims, secret, ttlSec = 3600, now = Date.now()) {
    if (!secret || secret.length < 32)
        throw new Error('JWT secret باید حداقل ۳۲ نویسه باشد');
    const body = b64(JSON.stringify({ ...claims, exp: Math.floor(now / 1000) + ttlSec }));
    const head = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    return `${head}.${body}.${b64((0, crypto_1.createHmac)('sha256', secret).update(`${head}.${body}`).digest())}`;
}
function verifyToken(t, secret, now = Date.now()) {
    const [h, b, s] = t.split('.');
    if (!h || !b || !s)
        return null;
    const sig = (0, crypto_1.createHmac)('sha256', secret).update(`${h}.${b}`).digest();
    const got = Buffer.from(s, 'base64url');
    if (got.length !== sig.length || !(0, crypto_1.timingSafeEqual)(got, sig))
        return null;
    const c = JSON.parse(Buffer.from(b, 'base64url').toString());
    return c.exp * 1000 > now ? c : null;
}
const W = {
    owner: '*', accountant: '*', viewer: [],
    sales: ['invoices', 'payments', 'parties', 'proformas', 'orders', 'cheques'],
    warehouse: ['products', 'transfers', 'warehouses'],
};
const canWrite = (role, entity) => W[role] === '*' || W[role].includes(entity);
exports.canWrite = canWrite;
