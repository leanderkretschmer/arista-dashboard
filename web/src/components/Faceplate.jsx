import React from 'react';
import { portClass, fmtSpeed, LINK_LABEL } from '../api.js';
import { Icon } from './Icons.jsx';

// Port-Diagramm nach UniFi-Vorlage: gefüllte Quadrate, Nummer unten links, Symbol oben rechts,
// Gegenstelle als Beschriftung über der oberen und unter der unteren Reihe. Skaliert mit der Breite.
export const isUplink = (p) => p && (/uplink/i.test(p.config.description) || p.name === 'Ethernet48');
export const portLabel = (p) => p?.config.description || p?.neighbor?.device || '';

function tip(p) {
  const lines = [`${p.short}${p.config.description ? ' – ' + p.config.description : ''}`];
  lines.push(p.config.shutdown ? 'Abgeschaltet' : `${LINK_LABEL[p.link] || p.link}${p.link === 'connected' ? ' · ' + fmtSpeed(p.speedBps) : ''}`);
  if (p.lag) lines.push(`Mitglied von Port-Channel ${p.lag.id}`);
  if (p.neighbor) lines.push(`Nachbar: ${p.neighbor.device}`);
  return lines.join('\n');
}

function Port({ p, n, sel, dim, onClick, tag }) {
  const up = isUplink(p);
  return (
    <button className={`port ${portClass(p)} ${sel ? 'selected' : ''} ${dim ? 'dim' : ''} ${up ? 'up-ic' : ''}`} onClick={(e) => onClick(p, e)} title={tip(p)}
      aria-label={`${p.short}, ${p.config.shutdown ? 'abgeschaltet' : LINK_LABEL[p.link] || p.link}`} aria-pressed={sel}>
      <span className="ic">{up ? <Icon name="chevUp" /> : p.lag ? `L${p.lag.id}` : tag}</span>
      <span className="n">{n}</span>
    </button>
  );
}

const labelText = (p) => (p && (p.link === 'connected' || p.config.description) ? portLabel(p) : '');
// Eine Reihe Beschriftungen; steht daneben keine andere, darf der Text breiter laufen.
function Labels({ row, pos }) {
  const texts = row.map(labelText);
  return texts.map((t, j) => (
    <div key={`${pos}${j}`} className={`plabel ${pos} ${t ? 'has' : ''} ${!texts[j - 1] && !texts[j + 1] ? 'wide' : ''}`} title={t}>{t && <span>{t}</span>}</div>
  ));
}

export default function Faceplate({ ports, selected, visible, showDevices, onSelect, pick }) {
  const byNum = {}; const qsfp = {};
  for (const p of ports) {
    if (p.kind === 'rj45') byNum[p.number] = p;
    else (qsfp[p.number] ||= []).push(p);
  }
  for (const k of Object.keys(qsfp)) qsfp[k].sort((a, b) => a.lane - b.lane);
  const sel = new Set(selected);
  const dim = (p) => visible && !visible.has(p.name);
  const groups = [0, 1, 2, 3].map((b) => {
    const s = b * 12 + 1; const top = []; const bottom = [];
    for (let i = 0; i < 12; i += 2) { top.push(byNum[s + i]); bottom.push(byNum[s + i + 1]); }
    return { top, bottom };
  });
  const qTop = [49, 51].map((n) => qsfp[n]).filter(Boolean);
  const qBottom = [50, 52].map((n) => qsfp[n]).filter(Boolean);

  const Q = ({ lanes }) => {
    const l1 = lanes[0];
    if (/40g/.test(l1.config.speed || '')) return <Port p={l1} n={l1.number} sel={lanes.some((l) => sel.has(l.name))} dim={dim(l1)} onClick={onSelect} tag="QSFP" />;
    return (
      <div className="lanes4" title={`Port ${l1.number}: 4 × 10G`}>
        {lanes.map((l) => <Port key={l.name} p={l} n={`${l.lane}`} sel={sel.has(l.name)} dim={dim(l)} onClick={onSelect} />)}
      </div>
    );
  };
  const qShown = (lanes) => (/40g/.test(lanes[0].config.speed || '') ? lanes[0] : lanes.find((l) => l.link === 'connected') || lanes[0]);

  return (
    <div className={`pd ${pick ? 'pick' : ''}`}>
      <div className="pd-inner">
        {groups.map((g, i) => (
          <div className="pg" key={i} style={{ '--cols': 6 }}>
            {showDevices && <Labels row={g.top} pos="top" />}
            {g.top.map((p) => p && <Port key={p.name} p={p} n={p.number} sel={sel.has(p.name)} dim={dim(p)} onClick={onSelect} />)}
            {g.bottom.map((p) => p && <Port key={p.name} p={p} n={p.number} sel={sel.has(p.name)} dim={dim(p)} onClick={onSelect} />)}
            {showDevices && <Labels row={g.bottom} pos="bottom" />}
          </div>
        ))}
        <div className="pg" style={{ '--cols': 2 }}>
          {showDevices && <Labels row={qTop.map(qShown)} pos="top" />}
          {qTop.map((l) => <Q key={l[0].name} lanes={l} />)}
          {qBottom.map((l) => <Q key={l[0].name} lanes={l} />)}
          {showDevices && <Labels row={qBottom.map(qShown)} pos="bottom" />}
        </div>
      </div>
    </div>
  );
}
