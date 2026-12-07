import React, { useEffect, useMemo, useState } from 'react';
import Faceplate, { isUplink } from './Faceplate.jsx';
import { Icon } from './Icons.jsx';
import { fmtSpeed, portClass } from '../api.js';

const LACP_LABEL = { active: 'LACP aktiv', passive: 'LACP passiv', on: 'Statisch' };

function Radio({ name, value, current, onChange, children }) {
  return <label><input type="radio" className="radio" name={name} checked={current === value} onChange={() => onChange(value)} />{children}</label>;
}

function formFor(lag, freeId) {
  if (!lag) return { isNew: true, id: String(freeId), description: '', enabled: true, lacp: 'active', members: [], mode: 'trunk', accessVlan: '1', nativeVlan: '1', allowedVlans: 'all' };
  const c = lag.config || {};
  return {
    isNew: false, id: String(lag.id), description: c.description || '', enabled: !c.shutdown, lacp: lag.lacp || 'active',
    members: lag.members.map((m) => m.name), mode: c.mode || 'trunk', accessVlan: String(c.accessVlan ?? 1), nativeVlan: String(c.nativeVlan ?? 1), allowedVlans: String(c.allowedVlans ?? 'all'),
  };
}

function LagPanel({ lag, state, freeId, onClose, onChange }) {
  const [form, setForm] = useState(() => formFor(lag, freeId));
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const id = Number(form.id);
  const idTaken = form.isNew && state.lags.some((l) => l.id === id);
  const idValid = Number.isInteger(id) && id >= 1 && id <= 2000 && !idTaken;
  // Wählbar sind echte Ports, die in keinem anderen LAG stecken.
  const selectable = useMemo(() => new Set(state.ports.filter((p) => p.link !== 'unknown' && (!p.lag || p.lag.id === id)).map((p) => p.name)), [state.ports, id]);
  const members = state.ports.filter((p) => form.members.includes(p.name));
  const toggle = (p) => { if (selectable.has(p.name)) set('members', form.members.includes(p.name) ? form.members.filter((n) => n !== p.name) : [...form.members, p.name]); };
  const tagged = form.allowedVlans === 'all' ? 'all' : form.allowedVlans === 'none' ? 'none' : 'custom';

  const before = lag ? lag.members.map((m) => m.name) : [];
  const touched = state.ports.filter((p) => form.members.includes(p.name) !== before.includes(p.name) || (lag && lag.lacp !== form.lacp && before.includes(p.name)));
  const live = touched.filter((p) => p.link === 'connected');
  const uplink = live.find(isUplink);
  const kinds = new Set(members.map((p) => (p.kind === 'qsfp' ? (/40g/.test(p.config.speed || '') ? '40G' : '10G') : 'RJ45')));
  const valid = idValid && form.members.length > 0 && (form.mode !== 'trunk' || form.allowedVlans.trim());

  function apply() {
    const changes = { description: form.description, shutdown: !form.enabled, mode: form.mode };
    if (form.mode === 'trunk') { changes.nativeVlan = Number(form.nativeVlan); changes.allowedVlans = form.allowedVlans.trim(); } else changes.accessVlan = Number(form.accessVlan);
    onChange([{ type: 'lag', action: 'set', id, lacp: form.lacp, members: form.members, changes }], `Port-Channel ${id} ${form.isNew ? 'anlegen' : 'ändern'}`);
  }

  return (
    <aside className="panel" aria-label="LAG-Einstellungen">
      <div className="panel-head">
        <h3>{form.isNew ? 'Neuer LAG' : `Port-Channel ${id} – Einstellungen`}</h3>
        <button className="icon-btn" onClick={onClose} aria-label="Schließen"><Icon name="close" size={18} /></button>
      </div>
      <div className="panel-body">
        <div className="psec">
          <label className="field"><span className="label">Name</span><input className="input" value={form.description} maxLength={80} placeholder="z. B. Bond Server 1" onChange={(e) => set('description', e.target.value)} /></label>
          {form.isNew && (
            <label className="field"><span className="label">Nummer (Port-Channel)</span>
              <input className="input num" type="number" min="1" max="2000" value={form.id} onChange={(e) => set('id', e.target.value)} />
              {idTaken && <span className="help" style={{ color: 'var(--red-text)' }}>Port-Channel {id} gibt es schon.</span>}
            </label>
          )}
          <div className="field"><span className="label">Status</span>
            <div className="radios">
              <Radio name="lag-st" value current={form.enabled} onChange={(v) => set('enabled', v)}>Aktiv</Radio>
              <Radio name="lag-st" value={false} current={form.enabled} onChange={(v) => set('enabled', v)}>Deaktiviert</Radio>
            </div>
          </div>
        </div>

        <div className="psec">
          <h4>Aggregation</h4>
          <div className="radios">
            <Radio name="lag-lacp" value="active" current={form.lacp} onChange={(v) => set('lacp', v)}>LACP aktiv</Radio>
            <Radio name="lag-lacp" value="passive" current={form.lacp} onChange={(v) => set('lacp', v)}>LACP passiv</Radio>
            <Radio name="lag-lacp" value="on" current={form.lacp} onChange={(v) => set('lacp', v)}>Statisch</Radio>
          </div>
          <p className="t3 s" style={{ margin: '12px 0 0' }}>{form.lacp === 'on' ? 'Ohne Protokoll: Die Gegenseite muss ebenfalls statisch bündeln.' : 'Die Gegenseite muss LACP (802.3ad) sprechen, auf Proxmox ein Bond im Modus 802.3ad.'}</p>
        </div>

        <div className="psec">
          <h4>Mitglieder ({form.members.length})</h4>
          <Faceplate ports={state.ports} selected={form.members} visible={selectable} showDevices={false} onSelect={toggle} pick />
          <div className="chips" style={{ marginTop: 12 }}>
            {members.map((p) => <span key={p.name} className={`chip ${p.link === 'connected' ? 'up' : ''}`}>{p.short}{p.config.description ? ` · ${p.config.description}` : ''}</span>)}
            {!members.length && <span className="t3 s">Ports im Diagramm anklicken. Blasse Ports gehören zu einem anderen LAG.</span>}
          </div>
        </div>

        <div className="psec">
          <h4>VLANs</h4>
          <div className="field"><span className="label">Port-Modus</span>
            <div className="radios">
              <Radio name="lag-md" value="trunk" current={form.mode} onChange={(v) => set('mode', v)}>Trunk</Radio>
              <Radio name="lag-md" value="access" current={form.mode} onChange={(v) => set('mode', v)}>Access</Radio>
            </div>
          </div>
          {form.mode === 'access' ? (
            <label className="field"><span className="label">VLAN / Netzwerk (untagged)</span><input className="input num" type="number" min="1" max="4094" value={form.accessVlan} onChange={(e) => set('accessVlan', e.target.value)} /></label>
          ) : (
            <>
              <label className="field"><span className="label">Native VLAN / Netzwerk</span><input className="input num" type="number" min="1" max="4094" value={form.nativeVlan} onChange={(e) => set('nativeVlan', e.target.value)} /></label>
              <div className="field"><span className="label">Tagged-VLAN-Verwaltung</span>
                <div className="radios">
                  <Radio name="lag-tg" value="all" current={tagged} onChange={() => set('allowedVlans', 'all')}>Alle erlauben</Radio>
                  <Radio name="lag-tg" value="none" current={tagged} onChange={() => set('allowedVlans', 'none')}>Alle blockieren</Radio>
                  <Radio name="lag-tg" value="custom" current={tagged} onChange={() => set('allowedVlans', '')}>Eigene</Radio>
                </div>
                {tagged === 'custom' && <input className="input mono" style={{ marginTop: 8 }} value={form.allowedVlans} placeholder="z. B. 27-29,1051" aria-label="Erlaubte VLANs" onChange={(e) => set('allowedVlans', e.target.value)} />}
              </div>
            </>
          )}
        </div>

        {kinds.size > 1 && <div className="banner warn"><Icon name="warn" size={18} /><span>Die gewählten Ports haben unterschiedliche Typen ({[...kinds].join(', ')}). In einem LAG müssen alle Ports gleich schnell sein.</span></div>}
        {live.length > 0 && (
          <div className={`banner ${uplink ? 'err' : 'warn'}`}><Icon name="warn" size={18} />
            <span>{uplink
              ? <><strong>{uplink.short} ist der Uplink.</strong> Ohne passenden LAG auf der Gegenseite trennt das den Switch vom Netz.</>
              : <>{live.map((p) => p.short).join(', ')} {live.length > 1 ? 'sind' : 'ist'} verbunden. Bis die Gegenseite den LAG ebenfalls bildet, ist die Verbindung unterbrochen.</>}</span>
          </div>
        )}
      </div>
      <div className="panel-foot">
        {!form.isNew && <button className="btn danger" onClick={() => onChange([{ type: 'lag', action: 'delete', id }], `Port-Channel ${id} löschen`)}>LAG löschen</button>}
        <button className="btn primary" disabled={!valid} onClick={apply}>{form.isNew ? 'LAG anlegen' : 'Änderungen anwenden'}</button>
      </div>
    </aside>
  );
}

export default function LagPage({ state, onChange, onPanel }) {
  const [editing, setEditing] = useState(null); // null | 'new' | LAG-Nummer
  const lags = state.lags || [];
  const freeId = useMemo(() => { let i = 1; while (lags.some((l) => l.id === i)) i++; return i; }, [lags]);
  const current = typeof editing === 'number' ? lags.find((l) => l.id === editing) : null;
  const open = editing === 'new' || !!current;
  useEffect(() => { onPanel(open); return () => onPanel(false); }, [open]); // eslint-disable-line
  const byName = Object.fromEntries(state.ports.map((p) => [p.name, p]));
  const natName = (id) => (Number(id) === 1 ? 'default' : state.vlans.named.find((v) => v.id === Number(id))?.name);

  return (
    <>
      <main className="main">
        <div className="page-bar">
          <h2 className="page-title">Link-Aggregation (LAG)</h2>
          <button className="btn primary" onClick={() => setEditing('new')}>LAG anlegen</button>
        </div>
        {!lags.length ? (
          <div className="empty">
            <p style={{ margin: '0 0 4px', color: 'var(--text-2)' }}>Noch kein LAG eingerichtet.</p>
            <p style={{ margin: '0 0 16px' }}>Ein LAG bündelt mehrere gleich schnelle Ports zu einer Verbindung, für mehr Durchsatz und Ausfallsicherheit.</p>
            <button className="btn primary" onClick={() => setEditing('new')}>Ersten LAG anlegen</button>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th className="sorted">LAG</th><th>Name</th><th>Protokoll</th><th>Mitglieder</th><th>Speed</th><th>Modus</th><th>Native VLAN</th></tr></thead>
              <tbody>
                {lags.map((l) => {
                  const up = l.link === 'connected'; const c = l.config || {};
                  const cls = c.shutdown ? 'off' : up ? portClass({ config: {}, link: 'connected', speedBps: l.members.find((m) => m.link === 'connected')?.speedBps || l.speedBps }) : '';
                  const nat = c.mode === 'trunk' ? c.nativeVlan : c.accessVlan;
                  return (
                    <tr key={l.id} className={`clickable ${editing === l.id ? 'selected' : ''}`} onClick={() => setEditing(editing === l.id ? null : l.id)}>
                      <td><span className="cell-port"><span className={`pico ${cls}`}>L</span>Po{l.id}</span></td>
                      <td>{c.description || <span className="t3">Port-Channel {l.id}</span>}</td>
                      <td>{LACP_LABEL[l.lacp] || <span className="t3">-</span>}</td>
                      <td><span className="chips">{l.members.map((m) => <span key={m.name} className={`chip ${m.link === 'connected' ? 'up' : ''}`} title={byName[m.name]?.config.description}>{m.short}</span>)}{!l.members.length && <span className="t3">keine</span>}</span></td>
                      <td className={up ? `sp-${cls}` : 't3'}>{c.shutdown ? 'Abgeschaltet' : up ? fmtSpeed(l.speedBps).replace('G', ' Gbit/s').replace('M', ' Mbit/s') : 'Nicht verbunden'}</td>
                      <td>{c.mode === 'trunk' ? 'Trunk' : 'Access'}</td>
                      <td>{natName(nat) ? `${natName(nat)} (${nat})` : nat}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
      {open && (
        <>
          <div className="panel-scrim" onClick={() => setEditing(null)} />
          <LagPanel key={String(editing)} lag={current} state={state} freeId={freeId} onClose={() => setEditing(null)} onChange={onChange} />
        </>
      )}
    </>
  );
}
