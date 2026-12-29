import { scrypt, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';
import { promisify } from 'node:util';

const kdf = promisify(scrypt), HOURS = 8, NAME = '__Host-room', env = process.env;
export const ready = () => !!(env.ADMIN_USER && env.ADMIN_HASH && env.SESSION_SECRET);
const sign = (what, text) => createHmac('sha256', env.SESSION_SECRET).update(`${what}:${text}`).digest('base64url');
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };

export async function hash(password, salt = randomBytes(16)) { return `${salt.toString('base64url')}.${(await kdf(password, salt, 32, { N: 32768, r: 8, maxmem: 64 << 20 })).toString('base64url')}`; }
export async function check(user, password) {
  const [salt] = env.ADMIN_HASH.split('.');
  const right = same(await hash(String(password).slice(0, 200), Buffer.from(salt, 'base64url')), env.ADMIN_HASH);
  return same(sign('user', user), sign('user', env.ADMIN_USER)) && right; // both are always checked, so timing gives nothing away
}

// The session lives in a signed cookie that scripts can't read. A new password or secret ends every session.
const seal = (body) => sign('session', `${body}.${env.ADMIN_HASH}`);
export function open() { const body = `${Date.now() + HOURS * 3600e3}.${randomBytes(12).toString('base64url')}`; return `${body}.${seal(body)}`; }
export const cookie = (value) => `${NAME}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${value ? HOURS * 3600 : 0}`;
export function session(request) {
  const value = (request.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(`${NAME}=`))?.slice(NAME.length + 1);
  if (!value) return null;
  const [until, id, mark] = value.split('.');
  return mark && same(mark, seal(`${until}.${id}`)) && +until > Date.now() ? value : null;
}
// CSRF: another site can neither send our cookie (SameSite), nor our Origin, nor know this token.
export const token = (sess) => sign('csrf', sess);
export const tokenOk = (request, sess) => same(request.headers.get('x-csrf-token') || '', token(sess));
export function sameSite(request) { try { return new URL(request.headers.get('origin')).host === request.headers.get('host'); } catch { return false; } }
export const who = (request) => sign('who', request.headers.get('x-real-ip') || 'unknown').slice(0, 22);
