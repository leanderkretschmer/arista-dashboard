import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Icon } from './Icons.jsx';

const LABEL = { commit: ['Übernommen', 'ok'], 'commit-failed': ['Fehlgeschlagen', 'err'], save: ['Gespeichert', 'info'], 'save-failed': ['Speichern fehlgeschlagen', 'err'] };

export default function AuditPage() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { api.get('/api/audit').then(setRows).catch((e) => setError(e.message)); }, []);
  return (
    <>
      <div className="page-head"><span className="t3">über das Dashboard</span></div>
      <section className="card">
        {error && <div className="card-body"><div className="banner err"><Icon name="warn" size={18} /><span>{error}</span></div></div>}
        {!rows && !error && <div className="empty"><span className="spinner" /> Lade…</div>}
        {rows && !rows.length && <div className="empty">Noch keine Änderungen über das Dashboard.</div>}
        {rows && rows.map((r, i) => {
          const [label, kind] = LABEL[r.action] || [r.action, ''];
          return (
            <div key={i} className="audit">
              <div className="meta"><span className={`pill ${kind}`}>{label}</span><span className="t2">{new Date(r.at).toLocaleString('de-DE')}</span><span className="t3">· {r.user}</span></div>
              {r.commands && <pre className="code">{r.commands.join('\n')}</pre>}
              {r.errors && <pre className="code" style={{ color: 'var(--red-text)' }}>{r.errors.join('\n')}</pre>}
            </div>
          );
        })}
      </section>
    </>
  );
}
