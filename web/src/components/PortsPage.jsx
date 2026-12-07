import React, { useEffect, useMemo, useState } from 'react';
import Faceplate, { isUplink } from './Faceplate.jsx';
import PortPanel from './PortPanel.jsx';
import { Icon } from './Icons.jsx';
import { fmtBps, fmtSpeed, fmtUptime, LINK_LABEL, portClass } from '../api.js';

const SPEED_LABEL = { s40: '40 GbE', s10: '10 GbE', s1: 'GbE', s100: 'FE' };
const DEFAULT_VIEW = { diagram: true, devices: true, vlans: false, stats: false };

function loadView() {
  try { return { ...DEFAULT_VIEW, ...JSON.parse(localStorage.getItem('ad-view') || '{}') }; } catch { return DEFAULT_VIEW; }
}
function Toggle({ checked, onChange, label }) {
  return <button type="button" role="switch" className="toggle" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} />;
}
function Section({ title, children }) {
  const [open, setOpen] = useState(true);
  return (
    <div className={`side-sec ${open ? '' : 'closed'}`}>
      <button className="head" onClick={() => setOpen(!open)} aria-expanded={open}>{title}<Icon name="chevUp" size={16} /></button>
      <div className="body">{children}</div>
    </div>
  );
}
const speedKey = (p) => (p.link === 'connected' ? portClass(p) : null);

export default function PortsPage({ state, onChange, onPanel }) {
  const [selected, setSelected] = useState([]);
  const [q, setQ] = useState('');
  const [view, setView] = useState(loadView);
  const [f, setF] = useState({ status: ['inuse'], mode: [], native: [], speed: [] });
  const [sideOpen, setSideOpen] = useState(() => window.innerWidth > 1000);
  const ports = state.ports;
  const sys = state.system;

  useEffect(() => { try { localStorage.setItem('ad-view', JSON.stringify(view)); } catch { /* egal */ } }, [view]);
  useEffect(() => { onPanel(selected.length > 0); return () => onPanel(false); }, [selected.length > 0]); // eslint-disable-line

  const toggleF = (k, v) => setF((s) => ({ ...s, [k]: s[k].includes(v) ? s[k].filter((x) => x !== v) : [...s[k], v] }));
  const nativeOf = (p) => (p.config.mode === 'trunk' ? p.config.nativeVlan : p.config.accessVlan);

  // Ungenutzte Lanes eines 40G-Ports sind keine eigenen Ports und tauchen in Zählern und Tabelle nicht auf.
  const real = useMemo(() => ports.filter((p) => p.link !== 'unknown'), [ports]);
  const counts = useMemo(() => {
    const c = { inuse: 0, down: 0, trunk: 0, access: 0, native: {}, speed: {} };
    for (const p of real) {
      if (p.link === 'connected') c.inuse++; else c.down++;
      c[p.config.mode === 'trunk' ? 'trunk' : 'access']++;
      c.native[nativeOf(p)] = (c.native[nativeOf(p)] || 0) + 1;
      const s = speedKey(p); if (s) c.speed[s] = (c.speed[s] || 0) + 1;
    }
    return c;
  }, [real]);

  const rows = real.filter((p) => {
    const up = p.link === 'connected';
    if (f.status.length && !f.status.includes(up ? 'inuse' : 'down')) return false;
    if (f.mode.length && !f.mode.includes(p.config.mode)) return false;
    if (f.native.length && !f.native.includes(nativeOf(p))) return false;
    if (f.speed.length && !f.speed.includes(speedKey(p))) return false;
    if (q) {
      const t = q.toLowerCase();
      return p.short.toLowerCase().includes(t) || p.config.description.toLowerCase().includes(t) || (p.neighbor?.device || '').toLowerCase().includes(t);
    }
    return true;
  });
  const filtered = q || f.mode.length || f.native.length || f.speed.length || f.status.length === 1;
  const narrowed = q || f.mode.length || f.native.length || f.speed.length;
  const visible = narrowed ? new Set(rows.map((p) => p.name)) : null;
  const selPorts = ports.filter((p) => selected.includes(p.name));
  const allSel = rows.length > 0 && rows.every((p) => selected.includes(p.name));
  const someSel = rows.some((p) => selected.includes(p.name));

  const open = (p) => setSelected(selected.length === 1 && selected[0] === p.name ? [] : [p.name]);
  const toggleSel = (p) => setSelected(selected.includes(p.name) ? selected.filter((n) => n !== p.name) : [...selected, p.name]);
  const onDiagram = (p, e) => (e?.metaKey || e?.ctrlKey || e?.shiftKey ? toggleSel(p) : open(p));
  const clear = () => { setF({ status: [], mode: [], native: [], speed: [] }); setQ(''); };
  const natName = (id) => (Number(id) === 1 ? 'default' : state.vlans.named.find((v) => v.id === Number(id))?.name);

  const Cb = ({ k, v, label, n }) => (
    <label className="cb-row"><input type="checkbox" className="cb" checked={f[k].includes(v)} onChange={() => toggleF(k, v)} />{label} ({n})</label>
  );

  return (
    <>
      <aside className={`side ${sideOpen ? '' : 'closed'}`} aria-label="Filter">
        <div className="search"><Icon name="search" size={16} /><input className="input" placeholder="Suchen" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Ports durchsuchen" /></div>
        <div className="side-device"><span className="bar" />{sys.hostname || 'Arista'} {sys.model?.replace('DCS-', '').replace('-R', '')}</div>
        <div className="kvrow"><span className="k">Modell</span><span className="v">{sys.model}</span></div>
        <div className="kvrow"><span className="k">Version</span><span className="v">{sys.version}</span></div>
        <div className="kvrow"><span className="k">Laufzeit</span><span className="v">{fmtUptime(sys.uptime)}</span></div>
        <div style={{ height: 8 }} />
        <div className="side-row">Port-Diagramm<Toggle checked={view.diagram} onChange={(v) => setView({ ...view, diagram: v })} label="Port-Diagramm" /></div>
        <div className="side-row">Verbundene Geräte<Toggle checked={view.devices} onChange={(v) => setView({ ...view, devices: v })} label="Verbundene Geräte" /></div>
        <div className="side-row">VLANs<Toggle checked={view.vlans} onChange={(v) => setView({ ...view, vlans: v })} label="VLAN-Spalten" /></div>
        <div className="side-row">Statistik<Toggle checked={view.stats} onChange={(v) => setView({ ...view, stats: v })} label="Statistik-Spalten" /></div>

        <Section title="Status">
          <Cb k="status" v="inuse" label="In Benutzung" n={counts.inuse} />
          <Cb k="status" v="down" label="Nicht verbunden" n={counts.down} />
        </Section>
        <Section title="Modus">
          <Cb k="mode" v="trunk" label="Trunk" n={counts.trunk} />
          <Cb k="mode" v="access" label="Access" n={counts.access} />
        </Section>
        <Section title="Native VLAN">
          {Object.keys(counts.native).map(Number).sort((a, b) => a - b).map((id) => (
            <Cb key={id} k="native" v={id} label={natName(id) ? `${natName(id)} · ${id}` : `VLAN ${id}`} n={counts.native[id]} />
          ))}
        </Section>
        <Section title="Link-Geschwindigkeit">
          {['s40', 's10', 's1', 's100'].filter((s) => counts.speed[s]).map((s) => <Cb key={s} k="speed" v={s} label={SPEED_LABEL[s]} n={counts.speed[s]} />)}
        </Section>
        <div className="side-links">
          <button className="link" disabled={!filtered && !f.status.length} onClick={clear}>Filter zurücksetzen</button>
        </div>
      </aside>
      <button className="side-collapse" onClick={() => setSideOpen(!sideOpen)} aria-label={sideOpen ? 'Filter ausblenden' : 'Filter einblenden'}>
        <Icon name="collapse" size={14} />
      </button>

      <main className="main ports-main">
        {view.diagram && <Faceplate ports={ports} selected={selected} visible={visible} showDevices={view.devices} onSelect={onDiagram} />}
        <div className="pd-bar">
          <button className="link s" onClick={() => setSelected(allSel ? [] : rows.map((p) => p.name))}>{allSel ? 'Auswahl aufheben' : 'Alle auswählen'}</button>
          <div className="legend">
            <span><i className="s40" />40 GbE</span><span><i className="s10" />10 GbE</span><span><i className="s1" />GbE</span><span><i className="s100" />FE</span>
            <span><i />Nicht verbunden</span><span><i className="off" />Abgeschaltet</span><span><Icon name="chevUp" size={12} />Uplink</span>
          </div>
        </div>

        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th className="cbc"><input type="checkbox" className="cb" aria-label="Alle auswählen" checked={allSel} ref={(el) => { if (el) el.indeterminate = !allSel && someSel; }} onChange={() => setSelected(allSel ? [] : rows.map((p) => p.name))} /></th>
                <th className="sorted">Port</th><th>Name</th><th>Verbindung</th><th>Speed</th><th>Modus</th><th>Native VLAN</th>
                {view.vlans && <th>Tagged VLANs</th>}
                <th className="hide-m">MACs</th>
                {view.stats && <><th className="right">↓ Rx</th><th className="right">↑ Tx</th><th className="right">Fehler</th></>}
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const cls = portClass(p); const up = p.link === 'connected';
                const errs = p.counters.inErrors + p.counters.outErrors;
                return (
                  <tr key={p.name} className={`clickable ${selected.includes(p.name) ? 'selected' : ''}`} onClick={() => open(p)}>
                    <td className="cbc" onClick={(e) => e.stopPropagation()}><input type="checkbox" className="cb" aria-label={`${p.short} auswählen`} checked={selected.includes(p.name)} onChange={() => toggleSel(p)} /></td>
                    <td><span className="cell-port"><span className={`pico ${cls}`} title={p.config.shutdown ? 'Abgeschaltet' : LINK_LABEL[p.link] || p.link}>{isUplink(p) ? <Icon name="chevUp" size={14} /> : p.kind === 'qsfp' ? 'Q' : ''}</span>{p.short.replace('Et', '')}</span></td>
                    <td>{p.config.description || <span className="t3">Port {p.short.replace('Et', '')}</span>}</td>
                    <td>{p.neighbor ? <span className="link">{p.neighbor.device}</span> : <span className="t3">-</span>}</td>
                    <td className={up ? `sp-${cls}` : 't3'}>{up ? `${fmtSpeed(p.speedBps).replace('G', ' GbE').replace('1 GbE', 'GbE').replace('100M', 'FE')}` : p.config.shutdown ? 'Abgeschaltet' : '-'}</td>
                    <td>{p.lag ? <span title={`Mitglied von Port-Channel ${p.lag.id}`}>LAG Po{p.lag.id}</span> : p.config.mode === 'trunk' ? 'Trunk' : 'Access'}</td>
                    <td>{natName(nativeOf(p)) ? `${natName(nativeOf(p))} (${nativeOf(p)})` : nativeOf(p)}</td>
                    {view.vlans && <td>{p.config.mode === 'trunk' ? (p.config.allowedVlans === 'all' ? 'Alle' : p.config.allowedVlans === 'none' ? 'Keine' : p.config.allowedVlans) : <span className="t3">-</span>}</td>}
                    <td className="hide-m">{p.macCount || <span className="t3">-</span>}</td>
                    {view.stats && <>
                      <td className="right">{up ? fmtBps(p.rates.inBps) : <span className="t3">-</span>}</td>
                      <td className="right">{up ? fmtBps(p.rates.outBps) : <span className="t3">-</span>}</td>
                      <td className="right" style={errs ? { color: 'var(--orange-text)' } : undefined}>{errs}</td>
                    </>}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && <div className="empty">Keine Ports für diese Filter. <button className="link" onClick={clear}>Filter zurücksetzen</button></div>}
        </div>
        <div className="tbl-foot">{rows.length} von {real.length} Ports</div>
      </main>

      {selPorts.length > 0 && (
        <>
          <div className="panel-scrim" onClick={() => setSelected([])} />
          <PortPanel key={selected.join(',')} ports={selPorts} state={state} onClose={() => setSelected([])} onChange={onChange} />
        </>
      )}
    </>
  );
}
