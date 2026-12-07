import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api.js';
import Login from './components/Login.jsx';
import PortsPage from './components/PortsPage.jsx';
import VlansPage from './components/VlansPage.jsx';
import LagPage from './components/LagPage.jsx';
import ClientsPage from './components/ClientsPage.jsx';
import LldpPage from './components/LldpPage.jsx';
import SystemPage from './components/SystemPage.jsx';
import LogsPage from './components/LogsPage.jsx';
import AuditPage from './components/AuditPage.jsx';
import ConfirmChange from './components/ConfirmChange.jsx';
import { Icon } from './components/Icons.jsx';

const NAV = [
  { id: 'ports', label: 'Ports', icon: 'ports' },
  { id: 'vlans', label: 'VLANs', icon: 'vlan' },
  { id: 'lags', label: 'LAG', icon: 'lag' },
  { id: 'clients', label: 'Clients', icon: 'clients' },
  { id: 'lldp', label: 'Nachbarn', icon: 'topology' },
  { id: 'system', label: 'System', icon: 'system' },
  { id: 'logs', label: 'Logs', icon: 'logs' },
  { id: 'audit', label: 'Änderungen', short: 'Verlauf', icon: 'history' },
];
const THEMES = ['system', 'light', 'dark'];
const THEME_LABEL = { system: 'Design: wie System', light: 'Design: hell', dark: 'Design: dunkel' };
const THEME_ICON = { system: 'auto', light: 'sun', dark: 'moon' };

function readTheme() {
  try { return localStorage.getItem('ad-theme') || 'system'; } catch { return 'system'; }
}
function applyTheme(t) {
  if (t === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
}
applyTheme(readTheme());

export default function App() {
  const [me, setMe] = useState(null);
  const [page, setPage] = useState(() => (location.hash.slice(1) || 'ports'));
  const [state, setState] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [change, setChange] = useState(null);
  const [toast, setToast] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
  const [theme, setTheme] = useState(readTheme);
  const [panelOpen, setPanelOpen] = useState(false);
  const toastTimer = useRef(null);

  useEffect(() => { api.get('/api/me').then(setMe).catch(() => setMe({ user: null })); }, []);
  useEffect(() => { if (NAV.some((n) => n.id === page)) history.replaceState(null, '', `#${page}`); }, [page]);
  useEffect(() => { applyTheme(theme); try { localStorage.setItem('ad-theme', theme); } catch { /* egal */ } }, [theme]);

  const showToast = useCallback((text, kind = 'ok') => {
    setToast({ text, kind });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 5000);
  }, []);

  const refresh = useCallback(async (force = false) => {
    try {
      setState(await api.get(`/api/state${force ? '?force=1' : ''}`));
      setLoadError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { setMe((m) => ({ ...m, user: null })); return; }
      setLoadError(e.message);
    }
  }, []);

  useEffect(() => {
    if (!me?.user) return undefined;
    refresh();
    const t = setInterval(() => { if (!document.hidden) refresh(); }, 5000);
    return () => clearInterval(t);
  }, [me?.user, refresh]);

  const requestChange = useCallback((ops, title) => setChange({ ops, title }), []);

  async function doSave() {
    setSaving(true);
    try {
      await api.post('/api/config/save');
      showToast('Konfiguration gespeichert');
      await refresh(true);
    } catch (e) {
      showToast(`Speichern fehlgeschlagen: ${e.message}`, 'err');
    } finally { setSaving(false); setConfirmSave(false); }
  }

  async function logout() {
    await api.post('/api/logout').catch(() => {});
    setMe((m) => ({ ...m, user: null })); setState(null);
  }

  const nextTheme = () => setTheme(THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]);

  if (!me) return <div className="splash">Lade…</div>;
  if (!me.user) return <Login configured={me.configured} host={me.switch} onLogin={(u) => setMe((m) => ({ ...m, user: u }))} />;

  const sys = state?.system;
  const current = NAV.find((n) => n.id === page) || NAV[0];

  return (
    <div className="shell">
      <header className="topbar">
        <div className="tb-device"><span className={`live ${loadError ? 'down' : ''}`} />{sys ? `${sys.hostname || 'Arista'} ${sys.model?.replace('DCS-', '').replace('-R', '')}` : 'Arista'}</div>
        <div className="tb-tab"><Icon name="logo" size={22} /><span>{current.label}</span></div>
        <div className="tb-word">Arista</div>
        <div className="tb-right">
          {loadError && <span className="pill err" title={loadError}>Switch nicht erreichbar</span>}
          {state && !state.unsaved && <span className="pill ok hide-m"><Icon name="check" size={14} />Gespeichert</span>}
          {state?.unsaved && (
            <button className="btn primary" disabled={saving} onClick={() => setConfirmSave(true)}>
              <Icon name="save" size={16} /><span className="hide-m">Konfiguration speichern</span><span className="show-m">Speichern</span>
            </button>
          )}
          <button className="icon-btn" onClick={() => refresh(true)} aria-label="Neu laden" title="Neu laden"><Icon name="refresh" /></button>
          <button className="icon-btn" onClick={nextTheme} aria-label={THEME_LABEL[theme]} title={THEME_LABEL[theme]}><Icon name={THEME_ICON[theme]} /></button>
          <button className="avatar" onClick={logout} aria-label={`Abmelden (${me.user})`} title={`Abmelden (${me.user})`}>{me.user.slice(0, 1)}</button>
        </div>
      </header>

      <nav className="rail" aria-label="Hauptnavigation">
        {NAV.map((n, i) => (
          <React.Fragment key={n.id}>
            {i === 5 && <><div className="rail-spacer" /><div className="rail-sep" /></>}
            <button className={`rail-btn ${page === n.id ? 'active' : ''}`} onClick={() => setPage(n.id)} aria-label={n.label} aria-current={page === n.id ? 'page' : undefined}>
              <Icon name={n.icon} size={24} /><span className="tip">{n.label}</span>
            </button>
          </React.Fragment>
        ))}
      </nav>

      <div className={`content ${panelOpen ? 'with-panel' : ''}`}>
        {!state && (
          <main className="main">
            <div className="empty">{loadError ? loadError : <><span className="spinner" /> Lade Zustand vom Switch…</>}</div>
          </main>
        )}
        {state && page === 'ports' && <PortsPage state={state} onChange={requestChange} onPanel={setPanelOpen} />}
        {state && page === 'lags' && <LagPage state={state} onChange={requestChange} onPanel={setPanelOpen} />}
        {state && page !== 'ports' && page !== 'lags' && (
          <main className="main">
            <h2 className="page-title">{current.label}</h2>
            {page === 'vlans' && <VlansPage state={state} onChange={requestChange} />}
            {page === 'clients' && <ClientsPage state={state} />}
            {page === 'lldp' && <LldpPage />}
            {page === 'system' && <SystemPage state={state} />}
            {page === 'logs' && <LogsPage />}
            {page === 'audit' && <AuditPage />}
          </main>
        )}
      </div>

      <nav className="bottom-nav" aria-label="Navigation">
        {NAV.map((n) => (
          <button key={n.id} className={page === n.id ? 'active' : ''} onClick={() => setPage(n.id)}><Icon name={n.icon} size={22} />{n.short || n.label}</button>
        ))}
      </nav>

      {change && (
        <ConfirmChange
          ops={change.ops}
          title={change.title}
          onClose={(result) => {
            setChange(null);
            if (result === 'committed') { showToast('Übernommen. Aktiv, aber noch nicht gespeichert.'); refresh(true); }
          }}
        />
      )}
      {confirmSave && (
        <div className="dialog-bg" onClick={() => !saving && setConfirmSave(false)}>
          <div className="dialog narrow" role="dialog" aria-modal="true" aria-labelledby="save-title" onClick={(e) => e.stopPropagation()}>
            <div className="dialog-head"><h3 id="save-title">Konfiguration speichern?</h3></div>
            <div className="dialog-body">
              <p>Die laufende Konfiguration wird dauerhaft gespeichert und gilt dann auch nach einem Neustart des Switches.</p>
              <pre className="code">copy running-config startup-config</pre>
            </div>
            <div className="dialog-foot">
              <button className="btn" disabled={saving} onClick={() => setConfirmSave(false)}>Abbrechen</button>
              <button className="btn primary" disabled={saving} onClick={doSave}>{saving ? <><span className="spinner" /> Speichere…</> : 'Speichern'}</button>
            </div>
          </div>
        </div>
      )}
      {toast && <div className={`toast ${toast.kind}`} role="status"><span className="dot" />{toast.text}</div>}
    </div>
  );
}
