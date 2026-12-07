export class ApiError extends Error {
  constructor(message, status, body) { super(message); this.status = status; this.body = body; }
}

async function request(method, url, body) {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json', 'X-Dash': '1' } : { 'X-Dash': '1' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* leer */ }
  if (!res.ok) throw new ApiError(data?.error || `Fehler ${res.status}`, res.status, data);
  return data;
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, body = {}) => request('POST', url, body),
};

// ---------- Formatierung ----------
export function fmtBps(bps) {
  if (!bps) return '0 bit/s';
  const u = ['bit/s', 'kbit/s', 'Mbit/s', 'Gbit/s'];
  let i = 0; let v = bps;
  while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; }
  return `${v.toFixed(v < 10 && i ? 1 : 0)} ${u[i]}`;
}
export function fmtBytes(b) {
  if (!b) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let i = 0; let v = b;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v < 10 && i ? 1 : 0)} ${u[i]}`;
}
export function fmtSpeed(bps) {
  if (!bps) return '–';
  if (bps >= 1e9) return `${bps / 1e9}G`;
  if (bps >= 1e6) return `${bps / 1e6}M`;
  return `${bps}`;
}
export function fmtUptime(sec) {
  if (!sec) return '–';
  const d = Math.floor(sec / 86400); const h = Math.floor((sec % 86400) / 3600); const m = Math.floor((sec % 3600) / 60);
  return d ? `${d} T ${h} Std` : `${h} Std ${m} Min`;
}
export function fmtAgo(ts) {
  if (!ts) return '–';
  const s = Math.max(0, Date.now() / 1000 - ts);
  if (s < 60) return 'gerade eben';
  if (s < 3600) return `vor ${Math.floor(s / 60)} Min`;
  if (s < 86400) return `vor ${Math.floor(s / 3600)} Std`;
  return `vor ${Math.floor(s / 86400)} Tagen`;
}

/** Status-Klasse eines Ports für Farbe in der Frontansicht. */
export function portClass(p) {
  if (!p) return 'empty';
  if (p.config.shutdown || p.link === 'disabled') return 'off';
  if (p.link === 'errdisabled') return 'err';
  if (p.link !== 'connected') return 'down';
  if (p.speedBps >= 40e9) return 's40';
  if (p.speedBps >= 10e9) return 's10';
  if (p.speedBps >= 1e9) return 's1';
  return 's100';
}

export const LINK_LABEL = {
  connected: 'Verbunden', notconnect: 'Kein Link', disabled: 'Abgeschaltet', errdisabled: 'Fehler (errdisabled)', inactive: 'Inaktiv', unknown: 'Inaktiv (40G-Modus)',
};

/** Welche VLANs führt ein Port laut Konfiguration? */
export function portCarriesVlan(p, id) {
  const c = p.config;
  if (c.mode === 'access') return { carries: c.accessVlan === id, tagged: false };
  if (c.nativeVlan === id) return { carries: true, tagged: false };
  const list = String(c.allowedVlans);
  if (list === 'all') return { carries: true, tagged: true };
  if (list === 'none') return { carries: false, tagged: true };
  for (const part of list.split(',')) {
    const [a, b] = part.split('-').map(Number);
    if (id >= a && id <= (b ?? a)) return { carries: true, tagged: true };
  }
  return { carries: false, tagged: true };
}
