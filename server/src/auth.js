// Login für das Dashboard: ein Benutzer, Passwort als scrypt-Hash, Sitzungen im Speicher.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = process.env.DATA_DIR || '/var/lib/arista-dash';
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');
const SESSION_TTL = 12 * 60 * 60 * 1000;
const COOKIE = 'ad_sess';

const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, SCRYPT);
  return { salt: salt.toString('base64'), hash: hash.toString('base64'), algo: 'scrypt', N: SCRYPT.N };
}

export function writeAuth(username, password) {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  const rec = { username, ...hashPassword(password), updatedAt: new Date().toISOString() };
  fs.writeFileSync(AUTH_FILE, JSON.stringify(rec, null, 2), { mode: 0o600 });
}

function readAuth() {
  try { return JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8')); } catch { return null; }
}

export function authConfigured() { return !!readAuth(); }

function verify(username, password) {
  const rec = readAuth();
  if (!rec || typeof username !== 'string' || typeof password !== 'string') return false;
  const hash = crypto.scryptSync(password, Buffer.from(rec.salt, 'base64'), 64, { ...SCRYPT, N: rec.N || SCRYPT.N });
  const expected = Buffer.from(rec.hash, 'base64');
  const userOk = crypto.timingSafeEqual(
    crypto.createHash('sha256').update(username).digest(),
    crypto.createHash('sha256').update(rec.username).digest(),
  );
  return userOk && expected.length === hash.length && crypto.timingSafeEqual(expected, hash);
}

// ---------- Sitzungen ----------
const sessions = new Map(); // token -> {user, exp}

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function currentUser(req) {
  const t = parseCookies(req)[COOKIE];
  if (!t) return null;
  const s = sessions.get(t);
  if (!s) return null;
  if (s.exp < Date.now()) { sessions.delete(t); return null; }
  return s.user;
}

// ---------- Schutz gegen Durchprobieren ----------
const fails = new Map(); // ip -> {count, until}
function blocked(ip) {
  const f = fails.get(ip);
  return f && f.until > Date.now() && f.count >= 5;
}
function noteFail(ip) {
  const f = fails.get(ip) || { count: 0, until: 0 };
  if (f.until < Date.now()) { f.count = 0; }
  f.count++;
  f.until = Date.now() + 15 * 60 * 1000;
  fails.set(ip, f);
}

export function loginHandler(req, res) {
  const ip = req.socket.remoteAddress;
  if (!authConfigured()) return res.status(503).json({ error: 'Kein Passwort gesetzt. Im Container ausführen: arista-dash-passwd' });
  if (blocked(ip)) return res.status(429).json({ error: 'Zu viele Fehlversuche. Bitte 15 Minuten warten.' });
  const { username, password } = req.body || {};
  if (!verify(username, password)) {
    noteFail(ip);
    return res.status(401).json({ error: 'Benutzername oder Passwort falsch' });
  }
  fails.delete(ip);
  const token = crypto.randomBytes(32).toString('base64url');
  sessions.set(token, { user: username, exp: Date.now() + SESSION_TTL });
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_TTL / 1000}`);
  res.json({ user: username });
}

export function logoutHandler(req, res) {
  const t = parseCookies(req)[COOKIE];
  if (t) sessions.delete(t);
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);
  res.json({ ok: true });
}

/** Middleware: Login erforderlich; schreibende Aufrufe brauchen zusätzlich den Header X-Dash (CSRF-Schutz). */
export function requireAuth(req, res, next) {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Nicht angemeldet' });
  if (req.method !== 'GET' && req.headers['x-dash'] !== '1') return res.status(403).json({ error: 'Fehlender Schutz-Header' });
  req.user = user;
  next();
}
