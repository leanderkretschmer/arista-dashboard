import React, { useState } from 'react';
import { portCarriesVlan } from '../api.js';
import { Icon } from './Icons.jsx';

export default function VlansPage({ state, onChange }) {
  const [lookup, setLookup] = useState('');
  const [newId, setNewId] = useState('');
  const [newName, setNewName] = useState('');
  const [edit, setEdit] = useState(null);

  const exists = (v) => state.vlans.ranges.split(',').some((part) => {
    const [a, b] = part.split('-').map(Number);
    return v >= a && v <= (b ?? a);
  });
  const id = Number(lookup);
  const valid = Number.isInteger(id) && id >= 1 && id <= 4094;
  const carriers = valid ? state.ports.map((p) => ({ p, ...portCarriesVlan(p, id) })).filter((x) => x.carries) : [];
  const nid = Number(newId);
  const nidValid = Number.isInteger(nid) && nid >= 1 && nid <= 4094;

  return (
    <>
      <div className="page-head">
        <span className="t3">{state.vlans.count} angelegt · <span className="mono">{state.vlans.ranges}</span></span>
      </div>
      <div className="grid-2">
        <section className="card">
          <div className="card-head"><h3>Benannte VLANs</h3></div>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>ID</th><th>Name</th><th className="right">Aktionen</th></tr></thead>
              <tbody>
                <tr><td>1</td><td>default</td><td className="right t3 s">Standard</td></tr>
                {state.vlans.named.map((v) => (
                  <tr key={v.id}>
                    <td>{v.id}</td>
                    <td>{edit?.id === v.id
                      ? <input className="input" value={edit.name} maxLength={32} onChange={(e) => setEdit({ ...edit, name: e.target.value })} aria-label="Neuer Name" autoFocus />
                      : v.name}</td>
                    <td><div className="actions">
                      {edit?.id === v.id ? (
                        <>
                          <button className="btn sm" onClick={() => setEdit(null)}>Abbrechen</button>
                          <button className="btn sm primary" onClick={() => { onChange([{ type: 'vlan', action: 'rename', id: v.id, name: edit.name.trim() }], `VLAN ${v.id} umbenennen`); setEdit(null); }}>Übernehmen</button>
                        </>
                      ) : (
                        <>
                          <button className="btn sm text" onClick={() => setEdit({ id: v.id, name: v.name })}>Umbenennen</button>
                          <button className="btn sm danger" onClick={() => onChange([{ type: 'vlan', action: 'delete', id: v.id }], `VLAN ${v.id} löschen`)}>Löschen</button>
                        </>
                      )}
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!state.vlans.named.length && <div className="empty">Keine VLANs mit Namen.</div>}
          </div>
        </section>

        <div className="stack">
          <section className="card">
            <div className="card-head"><h3>VLAN anlegen oder benennen</h3></div>
            <div className="card-body">
              <div className="inline-fields">
                <label className="field"><span className="label">VLAN-ID</span><input className="input num" type="number" min="1" max="4094" value={newId} onChange={(e) => setNewId(e.target.value)} /></label>
                <label className="field"><span className="label">Name (optional)</span><input className="input" value={newName} maxLength={32} placeholder="z. B. Restic-Net" onChange={(e) => setNewName(e.target.value)} /></label>
              </div>
              {nidValid && exists(nid) && <div className="banner info" style={{ marginBottom: 16 }}><Icon name="info" size={18} /><span>VLAN {nid} ist schon angelegt. Mit einem Namen wird es benannt.</span></div>}
              <div className="toolbar" style={{ justifyContent: 'flex-end' }}>
                <button className="btn danger" disabled={!nidValid || nid === 1 || !exists(nid)} onClick={() => onChange([{ type: 'vlan', action: 'delete', id: nid }], `VLAN ${nid} löschen`)}>Löschen</button>
                <button className="btn primary" disabled={!nidValid || (exists(nid) && !newName.trim())} onClick={() => onChange([{ type: 'vlan', action: exists(nid) ? 'rename' : 'create', id: nid, name: newName.trim() }], `VLAN ${nid} ${exists(nid) ? 'benennen' : 'anlegen'}`)}>{nidValid && exists(nid) ? 'Benennen' : 'Anlegen'}</button>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-head"><h3>An welchen Ports liegt ein VLAN an?</h3></div>
            <div className="card-body">
              <label className="field"><span className="label">VLAN-ID</span><input className="input num" type="number" min="1" max="4094" placeholder="z. B. 29" value={lookup} onChange={(e) => setLookup(e.target.value)} /></label>
              {valid && (
                <>
                  <p className="t2" style={{ margin: '0 0 12px' }}>{exists(id) ? 'Angelegt' : 'Nicht angelegt'} · an {carriers.length} Ports, davon {carriers.filter((c) => c.p.link === 'connected').length} verbunden</p>
                  <div className="chips">
                    {carriers.map(({ p, tagged }) => <span key={p.name} className={`chip ${p.link === 'connected' ? 'up' : ''}`} title={p.config.description}>{p.short} · {tagged ? 'tagged' : 'untagged'}</span>)}
                  </div>
                </>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
