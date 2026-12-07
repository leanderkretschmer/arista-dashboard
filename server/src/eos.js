// SSH-Verbindung zum Arista-Switch. Eine dauerhafte Verbindung, pro Befehl ein exec-Kanal.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Client } from 'ssh2';

const cfg = {
  host: process.env.SWITCH_HOST || '',
  port: Number(process.env.SWITCH_PORT || 22),
  username: process.env.SWITCH_USER || 'dashboard',
  keyPath: process.env.SWITCH_KEY || '/var/lib/arista-dash/id_ed25519',
  hostKeySha256: process.env.SWITCH_HOSTKEY_SHA256 || '',
};

let client = null;
let connecting = null;

function connect() {
  if (client) return Promise.resolve(client);
  if (connecting) return connecting;
  if (!cfg.host) return Promise.reject(new Error('SWITCH_HOST ist nicht gesetzt'));
  connecting = new Promise((resolve, reject) => {
    const c = new Client();
    c.on('ready', () => { client = c; connecting = null; resolve(c); })
      .on('error', (e) => { client = null; connecting = null; reject(e); })
      .on('close', () => { if (client === c) client = null; })
      .on('end', () => { if (client === c) client = null; });
    c.connect({
      host: cfg.host,
      port: cfg.port,
      username: cfg.username,
      privateKey: fs.readFileSync(cfg.keyPath),
      readyTimeout: 15000,
      keepaliveInterval: 15000,
      // Host-Key festnageln: nur der echte Switch wird akzeptiert.
      hostVerifier: (key) => {
        if (!cfg.hostKeySha256) return true;
        const fp = 'SHA256:' + crypto.createHash('sha256').update(key).digest('base64').replace(/=+$/, '');
        if (fp !== cfg.hostKeySha256) console.error(`Host-Key des Switches passt nicht: ${fp}`);
        return fp === cfg.hostKeySha256;
      },
    });
  });
  return connecting;
}

// Einfache Warteschlange: höchstens 3 gleichzeitige Kanäle zum Switch.
const MAX_PARALLEL = 3;
let active = 0;
const queue = [];
function schedule(fn) {
  return new Promise((resolve, reject) => {
    queue.push({ fn, resolve, reject });
    pump();
  });
}
function pump() {
  while (active < MAX_PARALLEL && queue.length) {
    const { fn, resolve, reject } = queue.shift();
    active++;
    fn().then(resolve, reject).finally(() => { active--; pump(); });
  }
}

function execOnce(text, timeout) {
  return connect().then((c) => new Promise((resolve, reject) => {
    c.exec(text, (err, stream) => {
      if (err) { client = null; return reject(err); }
      let out = '';
      const t = setTimeout(() => { try { stream.close(); } catch {} reject(new Error('Zeitüberschreitung beim Switch')); }, timeout);
      stream.on('data', (d) => { out += d; });
      stream.stderr.on('data', (d) => { out += d; });
      stream.on('close', () => { clearTimeout(t); resolve(out); });
    });
  }));
}

/** Führt CLI-Zeilen aus (beginnt immer mit "enable") und gibt die Rohausgabe zurück. */
export function run(lines, { timeout = 45000 } = {}) {
  const text = ['enable', ...lines].join('\n');
  return schedule(async () => {
    try {
      return await execOnce(text, timeout);
    } catch (e) {
      // Ein Neuversuch nach Verbindungsverlust.
      client = null;
      return execOnce(text, timeout);
    }
  });
}

/** Zeilen der Ausgabe, die EOS als Fehler kennzeichnet ("% ..."). */
export function errorLines(out) {
  return out.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('%'));
}

/** show-Befehl mit "| json" ausführen und parsen. */
export async function showJson(cmd) {
  const out = await run([`${cmd} | json`]);
  const i = out.indexOf('{');
  if (i < 0) throw new Error(`Keine JSON-Antwort auf "${cmd}": ${out.trim().slice(0, 200)}`);
  const obj = JSON.parse(out.slice(i));
  if (obj.errors) throw new Error(`${cmd}: ${obj.errors.join('; ')}`);
  return obj;
}

/** Mehrere show-Befehle mit "| json" in einem Aufruf; gibt die Objekte in derselben Reihenfolge zurück. */
export async function showJsonMulti(cmds) {
  const out = await run(cmds.map((c) => `${c} | json`), { timeout: 90000 });
  const results = [];
  let i = 0;
  while (results.length < cmds.length) {
    const start = out.indexOf('{', i);
    if (start < 0) break;
    // Ende des Objekts per Klammerzählung finden (Strings berücksichtigen).
    let depth = 0, inStr = false, esc = false, end = -1;
    for (let j = start; j < out.length; j++) {
      const ch = out[j];
      if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') { depth--; if (depth === 0) { end = j; break; } }
    }
    if (end < 0) break;
    results.push(JSON.parse(out.slice(start, end + 1)));
    i = end + 1;
  }
  if (results.length !== cmds.length) throw new Error(`Antwort des Switches unvollständig (${results.length}/${cmds.length})`);
  results.forEach((r, k) => { if (r.errors) throw new Error(`${cmds[k]}: ${r.errors.join('; ')}`); });
  return results;
}

export async function showText(cmd) {
  return run([cmd]);
}

export const switchHost = cfg.host;
