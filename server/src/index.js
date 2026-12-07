// Arista-Dashboard: HTTPS-Server mit API und ausgelieferter Weboberfläche.
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { run, errorLines, showText, switchHost } from './eos.js';
import { getState, invalidate, getMacTable, getLldp, getEnvironment, getLogs } from './state.js';
import { buildCommands, ValidationError } from './commands.js';
import { DATA_DIR, loginHandler, logoutHandler, requireAuth, currentUser, authConfigured } from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = process.env.WEB_DIR || path.resolve(__dirname, '../../web/dist');
const PORT = Number(process.env.PORT || 443);
const AUDIT = path.join(DATA_DIR, 'audit.log');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '200kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'");
  next();
});

function audit(entry) {
  try { fs.appendFileSync(AUDIT, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n', { mode: 0o600 }); } catch {}
}
const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((e) => {
  const code = e instanceof ValidationError ? 400 : 502;
  res.status(code).json({ error: e.message || String(e) });
});

// ---------- öffentlich ----------
app.get('/api/me', (req, res) => res.json({ user: currentUser(req), configured: authConfigured(), switch: switchHost }));
app.post('/api/login', loginHandler);
app.post('/api/logout', logoutHandler);

// ---------- ab hier Login nötig ----------
app.use('/api', requireAuth);

app.get('/api/state', wrap(async (req, res) => res.json(await getState({ force: req.query.force === '1' }))));
app.get('/api/mac', wrap(async (req, res) => res.json(await getMacTable())));
app.get('/api/lldp', wrap(async (req, res) => res.json(await getLldp())));
app.get('/api/environment', wrap(async (req, res) => res.json(await getEnvironment())));
app.get('/api/logs', wrap(async (req, res) => res.json(await getLogs(req.query.lines))));

// Vorbereitete Konfigurations-Sessions: Name -> {commands, user, created}
const pending = new Map();
const SESSION_MAX_AGE = 10 * 60 * 1000;

async function abortSession(name) {
  pending.delete(name);
  await run([`configure session ${name}`, 'abort']).catch(() => {});
}

setInterval(() => {
  for (const [name, p] of pending) if (Date.now() - p.created > SESSION_MAX_AGE) abortSession(name);
}, 60 * 1000).unref();

// Schritt 1: Befehle in einer Session vormerken, Fehler und echten Diff zurückgeben. Noch nichts aktiv.
app.post('/api/config/prepare', wrap(async (req, res) => {
  const state = await getState();
  const commands = buildCommands(req.body?.ops, state);
  const name = `dash${Date.now().toString(36)}`;
  const out = await run([`configure session ${name}`, ...commands.map((c) => c.trim()), 'end']);
  const errors = errorLines(out);
  if (errors.length) {
    await abortSession(name);
    return res.status(400).json({ error: 'Der Switch hat die Befehle abgelehnt. Es wurde nichts geändert.', errors, commands });
  }
  const diffOut = await showText(`show session-config named ${name} diffs`);
  pending.set(name, { commands, user: req.user, created: Date.now() });
  res.json({ session: name, commands, diff: diffOut.trim() });
}));

// Schritt 2: Session übernehmen (läuft danach auf dem Switch, ist aber noch nicht gespeichert).
app.post('/api/config/commit', wrap(async (req, res) => {
  const name = req.body?.session;
  const p = pending.get(name);
  if (!p) return res.status(404).json({ error: 'Diese Änderung ist abgelaufen oder unbekannt. Bitte neu prüfen.' });
  const out = await run([`configure session ${name}`, 'commit']);
  const errors = errorLines(out);
  pending.delete(name);
  await invalidate();
  if (errors.length) {
    await abortSession(name);
    audit({ user: req.user, action: 'commit-failed', session: name, commands: p.commands, errors });
    return res.status(502).json({ error: 'Übernehmen fehlgeschlagen. Die Session wurde verworfen.', errors });
  }
  audit({ user: req.user, action: 'commit', session: name, commands: p.commands });
  res.json({ ok: true });
}));

app.post('/api/config/abort', wrap(async (req, res) => {
  const name = req.body?.session;
  if (pending.has(name)) await abortSession(name);
  res.json({ ok: true });
}));

// Laufende Konfiguration dauerhaft speichern.
app.post('/api/config/save', wrap(async (req, res) => {
  const out = await run(['copy running-config startup-config']);
  await invalidate();
  if (!/Copy completed successfully/i.test(out)) {
    audit({ user: req.user, action: 'save-failed', output: out.trim().slice(0, 500) });
    return res.status(502).json({ error: 'Speichern fehlgeschlagen', errors: [out.trim()] });
  }
  audit({ user: req.user, action: 'save' });
  res.json({ ok: true });
}));

app.get('/api/audit', wrap(async (req, res) => {
  let lines = [];
  try { lines = fs.readFileSync(AUDIT, 'utf8').trim().split('\n').filter(Boolean).slice(-200).map((l) => JSON.parse(l)); } catch {}
  res.json(lines.reverse());
}));

// ---------- Weboberfläche ----------
app.use(express.static(WEB_DIR, { index: 'index.html', maxAge: '1h' }));
app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(WEB_DIR, 'index.html')));

// Beim Start liegengebliebene eigene Sessions verwerfen.
async function cleanupSessions() {
  try {
    const out = await showText('show configuration sessions');
    for (const m of out.matchAll(/^\s*(dash[a-z0-9]+)\s+pending/gm)) await run([`configure session ${m[1]}`, 'abort']);
  } catch (e) { console.error('Session-Aufräumen fehlgeschlagen:', e.message); }
}

const tlsKey = path.join(DATA_DIR, 'tls', 'key.pem');
const tlsCert = path.join(DATA_DIR, 'tls', 'cert.pem');
const server = fs.existsSync(tlsKey) && process.env.NO_TLS !== '1'
  ? https.createServer({ key: fs.readFileSync(tlsKey), cert: fs.readFileSync(tlsCert) }, app)
  : (console.warn('WARNUNG: kein TLS-Zertifikat gefunden, läuft ohne HTTPS (nur für lokale Tests).'), http.createServer(app));

server.listen(PORT, process.env.BIND || '0.0.0.0', () => {
  console.log(`Arista-Dashboard lauscht auf Port ${PORT}, Switch ${switchHost}`);
  cleanupSessions();
});
