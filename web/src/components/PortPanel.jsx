import React, { useEffect, useMemo, useState } from 'react';
import { fmtBps, fmtBytes, fmtSpeed, fmtAgo, LINK_LABEL } from '../api.js';
import { Icon } from './Icons.jsx';

function speedValue(p) {
  const s = p.config.speed || '';
  if (p.kind === 'qsfp') return /40g/.test(s) ? '40gfull' : '4x10g';
  if (/10g/.test(s)) return '10gfull';
  if (/1000/.test(s)) return '1gfull';
  if (/100full/.test(s)) return '100full';
  return 'auto';
}
function initialForm(p) {
  return {
    description: p.config.description || '',
    enabled: !p.config.shutdown,
    mode: p.config.mode,
    accessVlan: String(p.config.accessVlan ?? 1),
    nativeVlan: String(p.config.nativeVlan ?? 1),
    allowedVlans: String(p.config.allowedVlans ?? 'all'),
    speed: speedValue(p),
    mtu: p.config.mtu ? String(p.config.mtu) : '',
    portfast: p.config.portfast,
  };
}
function diffFor(p, form, touched) {
  const base = initialForm(p);
  const ch = {};
  const want = (k) => touched.has(k) && form[k] !== base[k];
  if (want('description')) ch.description = form.description;
  if (want('enabled')) ch.shutdown = !form.enabled;
  if (want('mode')) ch.mode = form.mode;
  const mode = touched.has('mode') ? form.mode : p.config.mode;
  if (mode === 'access' && want('accessVlan')) ch.accessVlan = Number(form.accessVlan);
  if (mode === 'trunk' && want('nativeVlan')) ch.nativeVlan = Number(form.nativeVlan);
  if (mode === 'trunk' && want('allowedVlans') && form.allowedVlans.trim()) ch.allowedVlans = form.allowedVlans.trim();
  if (want('speed') && (p.kind === 'rj45' || p.lane === 1)) ch.speed = form.speed;
  if (want('mtu')) ch.mtu = form.mtu === '' ? null : Number(form.mtu);
  if (want('portfast')) ch.portfast = form.portfast;
  return ch;
}

function Radio({ name, value, current, onChange, children }) {
  return <label><input type="radio" className="radio" name={name} checked={current === value} onChange={() => onChange(value)} />{children}</label>;
}

export default function PortPanel({ ports, state, onClose, onChange }) {
  const first = ports[0];
  const multi = ports.length > 1;
  const [tab, setTab] = useState('settings');
  const [form, setForm] = useState(() => initialForm(first));
  const [touched, setTouched] = useState(() => new Set());
  const [advanced, setAdvanced] = useState(() => (first.config.mtu || first.config.portfast ? 'manual' : 'auto'));
  const set = (k, v) => { setForm((f) => ({ ...f, [k]: v })); setTouched((t) => new Set(t).add(k)); };

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const allQsfp = ports.every((p) => p.kind === 'qsfp');
  const allRj45 = ports.every((p) => p.kind === 'rj45');
  const speedAllowed = allRj45 || (allQsfp && ports.every((p) => p.lane === 1));
  const tagged = form.allowedVlans === 'all' ? 'all' : form.allowedVlans === 'none' ? 'none' : 'custom';

  const ops = useMemo(() => ports
    .map((p) => ({ type: 'interface', name: p.name, changes: diffFor(p, form, touched) }))
    .filter((o) => Object.keys(o.changes).length), [ports, form, touched]);
  const risky = ports.filter((p) => p.link === 'connected' && ops.some((o) => o.name === p.name
    && ['shutdown', 'mode', 'accessVlan', 'nativeVlan', 'allowedVlans', 'speed'].some((k) => k in o.changes)));
  const uplink = risky.find((p) => /uplink/i.test(p.config.description) || p.name === 'Ethernet48');
  const vlanName = (id) => (Number(id) === 1 ? 'default' : state.vlans.named.find((v) => v.id === Number(id))?.name);
  const num = first.short.replace('Et', '');
  const uid = first.name;

  return (
    <aside className="panel" aria-label={multi ? 'Ausgewählte Ports' : `Port ${num}`}>
      <div className="panel-head">
        <h3 title={multi ? ports.map((p) => p.short).join(', ') : undefined}>{multi ? `${ports.length} Ports – Einstellungen` : `Port ${num} – Einstellungen`}</h3>
        <button className="icon-btn" onClick={onClose} aria-label="Schließen"><Icon name="close" size={18} /></button>
      </div>
      {!multi && (
        <div className="seg" role="tablist">
          <button role="tab" aria-selected={tab === 'settings'} aria-label="Einstellungen" title="Einstellungen" onClick={() => setTab('settings')}><Icon name="gear" size={22} /></button>
          <button role="tab" aria-selected={tab === 'stats'} aria-label="Statistik" title="Statistik" onClick={() => setTab('stats')}><Icon name="chart" size={22} /></button>
        </div>
      )}

      <div className="panel-body">
        {!multi && tab === 'stats' && (
          <>
            <div className="psec">
              <div className="kv"><span className="k">Status</span><span className="v">{first.config.shutdown ? 'Abgeschaltet' : (LINK_LABEL[first.link] || first.link)}</span></div>
              <div className="kv"><span className="k">Link-Geschwindigkeit</span><span className="v">{first.link === 'connected' ? `${fmtSpeed(first.speedBps)}bit/s${first.duplex === 'duplexFull' ? ' FDX' : ''}` : '-'}</span></div>
              <div className="kv"><span className="k">↓ Rx</span><span className="v">{fmtBps(first.rates.inBps)}</span></div>
              <div className="kv"><span className="k">↑ Tx</span><span className="v">{fmtBps(first.rates.outBps)}</span></div>
              <div className="kv"><span className="k">Daten ↓ / ↑</span><span className="v">{fmtBytes(first.counters.inOctets)} / {fmtBytes(first.counters.outOctets)}</span></div>
              <div className="kv"><span className="k">Fehler</span><span className="v">{first.counters.inErrors + first.counters.outErrors} (FCS {first.counters.fcs})</span></div>
              <div className="kv"><span className="k">Verworfen</span><span className="v">{first.counters.inDiscards + first.counters.outDiscards}</span></div>
              <div className="kv"><span className="k">Letzter Link-Wechsel</span><span className="v">{fmtAgo(first.lastChange)} ({first.counters.linkChanges}×)</span></div>
            </div>
            <div className="psec">
              <div className="kv"><span className="k">Verbunden mit</span><span className="v">{first.neighbor?.device || '-'}</span></div>
              <div className="kv"><span className="k">Port der Gegenstelle</span><span className="v">{first.neighbor?.port || '-'}</span></div>
              <div className="kv"><span className="k">MAC-Adressen</span><span className="v">{first.macCount}</span></div>
              <div className="kv"><span className="k">Typ</span><span className="v">{first.type}</span></div>
              <div className="kv"><span className="k">MAC-Adresse</span><span className="v">{first.mac}</span></div>
            </div>
          </>
        )}

        {(multi || tab === 'settings') && (
          <>
            {ports.some((p) => p.lag) && (
              <div className="banner info"><Icon name="info" size={18} /><span>{multi ? 'Mindestens ein Port gehört' : `Port ${num} gehört`} zu einem LAG (Port-Channel {ports.find((p) => p.lag).lag.id}). Modus und VLANs gelten am LAG und werden auf der Seite „LAG“ eingestellt.</span></div>
            )}
            <div className="psec">
              <label className="field">
                <span className="label">Name</span>
                <input className="input" value={form.description} maxLength={80} placeholder={`Port ${num}`} onChange={(e) => set('description', e.target.value)} />
              </label>
              <div className="field">
                <span className="label">Port-Status</span>
                <div className="radios">
                  <Radio name={`st-${uid}`} value current={form.enabled} onChange={(v) => set('enabled', v)}>Aktiv</Radio>
                  <Radio name={`st-${uid}`} value={false} current={form.enabled} onChange={(v) => set('enabled', v)}>Deaktiviert</Radio>
                </div>
              </div>
            </div>

            <div className="psec">
              <h4>Port-Modus</h4>
              <div className="radios">
                <Radio name={`md-${uid}`} value="trunk" current={form.mode} onChange={(v) => set('mode', v)}>Trunk</Radio>
                <Radio name={`md-${uid}`} value="access" current={form.mode} onChange={(v) => set('mode', v)}>Access</Radio>
              </div>
            </div>

            <div className="psec">
              <h4>Kerneinstellungen</h4>
              {form.mode === 'access' ? (
                <label className="field">
                  <span className="label">VLAN / Netzwerk (untagged)</span>
                  <input className="input num" type="number" min="1" max="4094" value={form.accessVlan} onChange={(e) => set('accessVlan', e.target.value)} />
                  {vlanName(form.accessVlan) && <span className="help">{vlanName(form.accessVlan)}</span>}
                </label>
              ) : (
                <>
                  <label className="field">
                    <span className="label">Native VLAN / Netzwerk</span>
                    <input className="input num" type="number" min="1" max="4094" value={form.nativeVlan} onChange={(e) => set('nativeVlan', e.target.value)} />
                    {vlanName(form.nativeVlan) && <span className="help">{vlanName(form.nativeVlan)}</span>}
                  </label>
                  <div className="field">
                    <span className="label">Tagged-VLAN-Verwaltung</span>
                    <div className="radios">
                      <Radio name={`tg-${uid}`} value="all" current={tagged} onChange={() => set('allowedVlans', 'all')}>Alle erlauben</Radio>
                      <Radio name={`tg-${uid}`} value="none" current={tagged} onChange={() => set('allowedVlans', 'none')}>Alle blockieren</Radio>
                      <Radio name={`tg-${uid}`} value="custom" current={tagged} onChange={() => set('allowedVlans', '')}>Eigene</Radio>
                    </div>
                    {tagged === 'custom' && <input className="input mono" style={{ marginTop: 8 }} value={form.allowedVlans} placeholder="z. B. 27-29,1051" aria-label="Erlaubte VLANs" onChange={(e) => set('allowedVlans', e.target.value)} />}
                  </div>
                </>
              )}
              {speedAllowed && allRj45 && (
                <>
                  <label className="check" style={{ marginTop: 4 }}>
                    <input type="checkbox" className="cb" checked={form.speed === 'auto'} onChange={(e) => set('speed', e.target.checked ? 'auto' : '10gfull')} />Link-Geschwindigkeit automatisch aushandeln
                  </label>
                  {form.speed !== 'auto' && (
                    <select className="select" style={{ marginTop: 12 }} value={form.speed} onChange={(e) => set('speed', e.target.value)} aria-label="Geschwindigkeit">
                      <option value="10gfull">10 GbE</option><option value="1gfull">1 GbE</option><option value="100full">100 MbE (FE)</option>
                    </select>
                  )}
                </>
              )}
              {allQsfp && (
                <div className="field" style={{ marginTop: 4 }}>
                  <span className="label">QSFP-Modus</span>
                  {speedAllowed ? (
                    <div className="radios">
                      <Radio name={`qs-${uid}`} value="40gfull" current={form.speed} onChange={(v) => set('speed', v)}>1 × 40 GbE</Radio>
                      <Radio name={`qs-${uid}`} value="4x10g" current={form.speed} onChange={(v) => set('speed', v)}>4 × 10 GbE</Radio>
                    </div>
                  ) : <span className="help">Wird an Lane /1 des Ports eingestellt.</span>}
                </div>
              )}
            </div>

            <div className="psec">
              <div className="head-row">
                <h4>Erweitert</h4>
                <div className="seg" role="group" aria-label="Erweitert">
                  <button type="button" aria-pressed={advanced === 'auto'} onClick={() => setAdvanced('auto')}>Auto</button>
                  <button type="button" aria-pressed={advanced === 'manual'} onClick={() => setAdvanced('manual')}>Manuell</button>
                </div>
              </div>
              {advanced === 'manual' && (
                <div style={{ marginTop: 16 }}>
                  <label className="field">
                    <span className="label">MTU</span>
                    <input className="input num" type="number" min="68" max="9214" placeholder={`Standard (${first.mtuOper || 9214})`} value={form.mtu} onChange={(e) => set('mtu', e.target.value)} />
                  </label>
                  <label className="check">
                    <input type="checkbox" className="cb" checked={form.portfast} onChange={(e) => set('portfast', e.target.checked)} />Portfast (Edge-Port, leitet sofort weiter)
                  </label>
                </div>
              )}
            </div>

            {risky.length > 0 && (
              <div className={`banner ${uplink ? 'err' : 'warn'}`}>
                <Icon name="warn" size={18} />
                <span>{uplink
                  ? <><strong>Port {uplink.short.replace('Et', '')} ist der Uplink.</strong> Eine falsche Einstellung trennt den Switch vom Netz.</>
                  : <>{risky.map((p) => p.short).join(', ')} {risky.length > 1 ? 'sind' : 'ist'} verbunden. Die Änderung kann laufende Verbindungen unterbrechen.</>}</span>
              </div>
            )}
          </>
        )}
      </div>

      {ops.length > 0 && (
        <div className="panel-foot">
          <button className="btn" onClick={() => { setForm(initialForm(first)); setTouched(new Set()); }}>Abbrechen</button>
          <button className="btn primary" onClick={() => onChange(ops, multi ? `${ports.length} Ports ändern` : `Port ${num} ändern`)}>Änderungen anwenden</button>
        </div>
      )}
    </aside>
  );
}
