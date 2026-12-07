import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Icon } from './Icons.jsx';

export default function LldpPage() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { api.get('/api/lldp').then(setRows).catch((e) => setError(e.message)); }, []);
  return (
    <>
      <div className="page-head">{rows && <span className="t3">{rows.length} über LLDP</span>}</div>
      <section className="card">
        {error && <div className="card-body"><div className="banner err"><Icon name="warn" size={18} /><span>{error}</span></div></div>}
        {!rows && !error && <div className="empty"><span className="spinner" /> Lade…</div>}
        {rows && (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Lokaler Port</th><th>Gerät</th><th>Port der Gegenstelle</th><th>Chassis-ID</th><th>Management</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} title={r.systemDescription}>
                    <td>{r.port.replace('Ethernet', 'Et').replace('Management', 'Ma')}</td>
                    <td>{r.systemName || <span className="t3">–</span>}</td>
                    <td>{r.portId}{r.portDescription ? <span className="t3"> · {r.portDescription}</span> : ''}</td>
                    <td className="mono s">{r.chassisId}</td>
                    <td className="mono s">{r.mgmt || <span className="t3">–</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && <div className="empty">Keine LLDP-Nachbarn.</div>}
          </div>
        )}
      </section>
    </>
  );
}
