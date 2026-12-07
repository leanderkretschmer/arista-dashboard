import React, { useState } from 'react';
import { api } from '../api.js';
import { Icon } from './Icons.jsx';

export default function Login({ configured, host, onLogin }) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(null);
    try { onLogin((await api.post('/api/login', { username, password })).user); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        <div className="logo"><Icon name="logo" size={40} /></div>
        <h1>Arista Dashboard</h1>
        <div className="sub">{host ? `Switch ${host}` : 'Switch-Verwaltung'}</div>
        {!configured && <div className="banner warn" style={{ marginBottom: 16 }}><Icon name="warn" size={18} /><span>Noch kein Passwort gesetzt. Im Container <code>arista-dash-passwd</code> ausführen.</span></div>}
        <label className="field"><span className="label">Benutzername</span><input className="input" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} /></label>
        <label className="field"><span className="label">Passwort</span><input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus /></label>
        {error && <div className="banner err" style={{ marginBottom: 12 }}><Icon name="warn" size={18} /><span>{error}</span></div>}
        <button className="btn primary" disabled={busy || !password}>{busy ? <><span className="spinner" /> Anmelden…</> : 'Anmelden'}</button>
      </form>
    </div>
  );
}
