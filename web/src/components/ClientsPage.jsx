import React, { useEffect, useState } from 'react';
import { api, fmtAgo } from '../api.js';
import { Icon } from './Icons.jsx';

export default function ClientsPage({ state }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    const load = () => api.get('/api/mac').then((r) => { setRows(r); setError(null); }).catch((e) => setError(e.message));
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, []);

  const desc = Object.fromEntries(state.ports.map((p) => [p.name, p.config.description]));
  const list = (rows || []).filter((r) => !q || `${r.mac} ${r.port} ${r.vlan} ${desc[r.port] || ''}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <div className="page-head">{rows && <span className="t3">{rows.length} MAC-Adressen</span>}</div>
      <section className="card">
        <div className="card-head">
          <h3>MAC-Adresstabelle</h3>
          <div className="search"><Icon name="search" size={16} /><input className="input" placeholder="MAC, Port oder VLAN" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Clients durchsuchen" /></div>
        </div>
        {error && <div className="card-body"><div className="banner err"><Icon name="warn" size={18} /><span>{error}</span></div></div>}
        {!rows && !error && <div className="empty"><span className="spinner" /> Lade…</div>}
        {rows && (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>MAC-Adresse</th><th>VLAN</th><th>Port</th><th>Port-Name</th><th>Typ</th><th>Zuletzt gewandert</th></tr></thead>
              <tbody>
                {list.map((r) => (
                  <tr key={`${r.mac}-${r.vlan}`}>
                    <td className="mono">{r.mac}</td><td>{r.vlan}</td><td>{r.port.replace('Ethernet', 'Et')}</td>
                    <td>{desc[r.port] || <span className="t3">–</span>}</td><td className="t2">{r.type}</td><td className="t2">{r.moves ? fmtAgo(r.lastMove) : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!list.length && <div className="empty">Keine Treffer.</div>}
          </div>
        )}
      </section>
    </>
  );
}
