import React, { useEffect, useState } from 'react';
import { api, fmtUptime } from '../api.js';
import { Icon } from './Icons.jsx';

const OK = new Set(['temperatureOk', 'coolingOk', 'ok']);

export default function SystemPage({ state }) {
  const [env, setEnv] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    const load = () => api.get('/api/environment').then((e) => { setEnv(e); setError(null); }).catch((e) => setError(e.message));
    load(); const t = setInterval(load, 30000); return () => clearInterval(t);
  }, []);
  const s = state.system;
  const mem = s.memTotal ? Math.round((1 - s.memFree / s.memTotal) * 100) : 0;
  const hot = env?.temps.filter((t) => t.current != null).sort((a, b) => b.current - a.current).slice(0, 10) || [];

  return (
    <>
      <div className="grid-2">
        <section className="card">
          <div className="card-head"><h3>Gerät</h3></div>
          <div className="card-body">
            <div className="kv-grid">
              <div><div className="k">Modell</div><div className="v">{s.model}</div></div>
              <div><div className="k">EOS-Version</div><div className="v">{s.version}</div></div>
              <div><div className="k">Seriennummer</div><div className="v mono s">{s.serial}</div></div>
              <div><div className="k">System-MAC</div><div className="v mono s">{s.systemMac}</div></div>
              <div><div className="k">Hardware-Revision</div><div className="v">{s.hardwareRevision}</div></div>
              <div><div className="k">Laufzeit</div><div className="v">{fmtUptime(s.uptime)}</div></div>
              <div><div className="k">Spanning-Tree</div><div className="v">{s.stpMode?.toUpperCase()}</div></div>
              <div><div className="k">QSFP-Standardmodus</div><div className="v">{s.qsfpDefault}</div></div>
            </div>
            <div style={{ marginTop: 20 }}>
              <div className="toolbar" style={{ justifyContent: 'space-between', marginBottom: 6 }}><span className="t3 s">Arbeitsspeicher</span><span className="s num">{mem} %</span></div>
              <div className="meter"><span style={{ width: `${mem}%` }} /></div>
            </div>
          </div>
        </section>

        <div className="stack">
          {error && <div className="banner err"><Icon name="warn" size={18} /><span>{error}</span></div>}
          {!env && !error && <section className="card"><div className="empty"><span className="spinner" /> Lade Umgebungsdaten…</div></section>}
          {env && (
            <>
              <section className="card">
                <div className="card-head">
                  <h3>Umgebung</h3>
                  <div className="toolbar">
                    <span className={`pill ${OK.has(env.temperatureStatus) ? 'ok' : 'err'}`}>Temperatur {OK.has(env.temperatureStatus) ? 'OK' : env.temperatureStatus}</span>
                    <span className={`pill ${OK.has(env.coolingStatus) ? 'ok' : 'err'}`}>Kühlung {OK.has(env.coolingStatus) ? 'OK' : env.coolingStatus}</span>
                  </div>
                </div>
                <table className="tbl">
                  <thead><tr><th>Netzteil</th><th>Modell</th><th>Status</th><th className="right">Leistung</th></tr></thead>
                  <tbody>
                    {env.psus.map((p) => (
                      <tr key={p.id}><td>PSU {p.id}</td><td className="t2">{p.model}</td>
                        <td><span className={`pill ${p.state === 'ok' ? 'ok' : 'warn'}`}>{p.state}</span></td>
                        <td className="right">{p.outputPower != null ? `${Math.round(p.outputPower)} W` : '–'}{p.capacity ? <span className="t3"> / {p.capacity} W</span> : ''}</td></tr>
                    ))}
                  </tbody>
                </table>
              </section>
              <section className="card">
                <div className="card-head"><h3>Lüfter</h3>{env.ambient != null && <span className="t3 s">Umgebung {Math.round(env.ambient)} °C</span>}</div>
                <table className="tbl">
                  <tbody>
                    {env.fans.map((f) => <tr key={f.name}><td>{f.name}</td><td><span className={`pill ${f.status === 'ok' ? 'ok' : 'warn'}`}>{f.status}</span></td><td className="right">{f.speed != null ? `${f.speed} %` : '–'}</td></tr>)}
                  </tbody>
                </table>
              </section>
              <section className="card">
                <div className="card-head"><h3>Wärmste Sensoren</h3></div>
                <table className="tbl">
                  <tbody>
                    {hot.map((t) => <tr key={t.name}><td className="t2">{t.name}</td><td className="right" style={t.alert ? { color: 'var(--red-text)' } : undefined}>{t.current?.toFixed(1)} °C</td><td className="right t3 s">max {t.max} °C</td></tr>)}
                  </tbody>
                </table>
              </section>
            </>
          )}
        </div>
      </div>
    </>
  );
}
