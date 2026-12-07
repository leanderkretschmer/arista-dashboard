import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Icon } from './Icons.jsx';

export default function LogsPage() {
  const [lines, setLines] = useState(null);
  const [error, setError] = useState(null);
  const [q, setQ] = useState('');
  const [count, setCount] = useState(200);
  useEffect(() => { setLines(null); api.get(`/api/logs?lines=${count}`).then(setLines).catch((e) => setError(e.message)); }, [count]);
  const list = (lines || []).filter((l) => !q || l.toLowerCase().includes(q.toLowerCase())).reverse();
  return (
    <>
      <section className="card">
        <div className="card-head">
          <select className="select" style={{ width: 160 }} value={count} onChange={(e) => setCount(Number(e.target.value))} aria-label="Anzahl Zeilen">
            {[100, 200, 500, 1000].map((n) => <option key={n} value={n}>Letzte {n}</option>)}
          </select>
          <div className="search"><Icon name="search" size={16} /><input className="input" placeholder="Filtern" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Logs filtern" /></div>
        </div>
        {error && <div className="card-body"><div className="banner err"><Icon name="warn" size={18} /><span>{error}</span></div></div>}
        {!lines && !error && <div className="empty"><span className="spinner" /> Lade…</div>}
        {lines && <pre className="logs mono">{list.map((l, i) => <span key={i} className={/-[0-3]-|ERR|CRIT/.test(l) ? 'lv-err' : /-4-|WARN/.test(l) ? 'lv-warn' : ''}>{l}{'\n'}</span>)}</pre>}
      </section>
    </>
  );
}
