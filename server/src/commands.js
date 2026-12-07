// Übersetzt strukturierte Änderungen aus der Oberfläche in EOS-Befehle.
// Alles wird streng geprüft: Freitext erreicht den Switch nur als geprüfte Beschreibung bzw. VLAN-Name.

const IF_RE = /^Ethernet(\d{1,2})(?:\/([1-4]))?$/;
const VLAN_LIST_RE = /^(all|none|\d{1,4}(-\d{1,4})?(,\d{1,4}(-\d{1,4})?)*)$/;
const VLAN_NAME_RE = /^[A-Za-z0-9_.\-]{1,32}$/;
const DESC_RE = /^[\x20-\x7E]{0,80}$/; // druckbares ASCII, ohne Zeilenumbruch

const RJ45_SPEEDS = { auto: 'speed auto', '10gfull': 'speed forced 10gfull', '1gfull': 'speed forced 1000full', '100full': 'speed forced 100full' };
const LACP_MODES = ['active', 'passive', 'on'];

export class ValidationError extends Error {}

function vlanId(v, what) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 4094) throw new ValidationError(`${what}: ungültige VLAN-ID "${v}" (1–4094)`);
  return n;
}

function vlanList(text, what) {
  const s = String(text).replace(/\s+/g, '');
  if (!VLAN_LIST_RE.test(s)) throw new ValidationError(`${what}: ungültige VLAN-Liste "${text}"`);
  if (s !== 'all' && s !== 'none') {
    for (const part of s.split(',')) {
      const [a, b] = part.split('-').map(Number);
      vlanId(a, what);
      if (b !== undefined) { vlanId(b, what); if (b < a) throw new ValidationError(`${what}: Bereich ${part} ist rückwärts`); }
    }
  }
  return s;
}

/** Einstellungen, die Ethernet-Ports und Port-Channels gemeinsam haben. */
function commonCommands(c) {
  const cmds = [];
  if ('description' in c) {
    const d = String(c.description ?? '');
    if (!DESC_RE.test(d)) throw new ValidationError('Name: nur druckbare Zeichen ohne Umlaute, höchstens 80');
    cmds.push(d.trim() ? `description ${d.trim()}` : 'no description');
  }
  if ('shutdown' in c) cmds.push(c.shutdown ? 'shutdown' : 'no shutdown');
  if ('mode' in c) {
    if (!['access', 'trunk'].includes(c.mode)) throw new ValidationError('Modus muss access oder trunk sein');
    cmds.push(`switchport mode ${c.mode}`);
  }
  if ('accessVlan' in c) cmds.push(`switchport access vlan ${vlanId(c.accessVlan, 'Access-VLAN')}`);
  if ('nativeVlan' in c) cmds.push(`switchport trunk native vlan ${vlanId(c.nativeVlan, 'Native-VLAN')}`);
  if ('allowedVlans' in c) cmds.push(`switchport trunk allowed vlan ${vlanList(c.allowedVlans, 'Erlaubte VLANs')}`);
  return cmds;
}

function interfaceCommands(op, known) {
  const m = IF_RE.exec(op.name || '');
  if (!m || !known.has(op.name)) throw new ValidationError(`Unbekanntes Interface "${op.name}"`);
  const qsfp = Number(m[1]) >= 49;
  const c = op.changes || {};
  const cmds = commonCommands(c);

  if ('speed' in c) {
    if (qsfp) {
      if (m[2] && m[2] !== '1') throw new ValidationError('Die Geschwindigkeit eines QSFP-Ports wird an der Lane /1 eingestellt');
      if (c.speed === '40gfull') cmds.push('speed forced 40gfull');
      else if (c.speed === '4x10g') cmds.push('no speed');
      else throw new ValidationError('QSFP-Geschwindigkeit muss 40gfull oder 4x10g sein');
    } else {
      if (!RJ45_SPEEDS[c.speed]) throw new ValidationError('Ungültige Geschwindigkeit');
      cmds.push(RJ45_SPEEDS[c.speed]);
    }
  }
  if ('mtu' in c) {
    if (c.mtu === null || c.mtu === '') cmds.push('no mtu');
    else {
      const n = Number(c.mtu);
      if (!Number.isInteger(n) || n < 68 || n > 9214) throw new ValidationError('MTU muss zwischen 68 und 9214 liegen');
      cmds.push(`mtu ${n}`);
    }
  }
  if ('portfast' in c) cmds.push(c.portfast ? 'spanning-tree portfast' : 'no spanning-tree portfast');

  if (!cmds.length) return [];
  return [`interface ${op.name}`, ...cmds.map((x) => `   ${x}`)];
}

function vlanCommands(op) {
  const id = vlanId(op.id, 'VLAN');
  if (op.action === 'create' || op.action === 'rename') {
    const cmds = [`vlan ${id}`];
    if (op.name !== undefined && op.name !== '') {
      if (!VLAN_NAME_RE.test(op.name)) throw new ValidationError('VLAN-Name: 1–32 Zeichen aus A–Z, a–z, 0–9, _ . -');
      cmds.push(`   name ${op.name}`);
    } else if (op.action === 'rename') cmds.push('   no name');
    return cmds;
  }
  if (op.action === 'delete') {
    if (id === 1) throw new ValidationError('VLAN 1 kann nicht gelöscht werden');
    return [`no vlan ${id}`];
  }
  throw new ValidationError(`Unbekannte VLAN-Aktion "${op.action}"`);
}

/** Port-Channel (LAG) anlegen, ändern oder löschen. Die Mitgliederliste ist der Soll-Zustand. */
function lagCommands(op, known, lags) {
  const id = Number(op.id);
  if (!Number.isInteger(id) || id < 1 || id > 2000) throw new ValidationError('LAG-Nummer muss zwischen 1 und 2000 liegen');
  const current = lags.find((l) => l.id === id);
  const curMembers = current ? current.members.map((m) => m.name) : [];

  if (op.action === 'delete') {
    if (!current) throw new ValidationError(`Port-Channel ${id} gibt es nicht`);
    const out = [];
    for (const name of curMembers) out.push(`interface ${name}`, '   no channel-group');
    out.push(`no interface Port-Channel${id}`);
    return out;
  }
  if (op.action !== 'set') throw new ValidationError(`Unbekannte LAG-Aktion "${op.action}"`);

  const lacp = op.lacp;
  if (!LACP_MODES.includes(lacp)) throw new ValidationError('Protokoll muss active, passive oder on sein');
  const members = [...new Set(op.members || [])];
  if (!members.length) throw new ValidationError('Ein LAG braucht mindestens einen Port');
  if (members.length > 16) throw new ValidationError('Höchstens 16 Ports pro LAG');
  for (const name of members) {
    if (!IF_RE.test(name) || !known.has(name)) throw new ValidationError(`Unbekanntes Interface "${name}"`);
    const other = lags.find((l) => l.id !== id && l.members.some((m) => m.name === name));
    if (other) throw new ValidationError(`${name} gehört schon zu Port-Channel ${other.id}`);
  }

  const out = [`interface Port-Channel${id}`, ...commonCommands(op.changes || {}).map((x) => `   ${x}`)];
  const lacpChanged = current && current.lacp && current.lacp !== lacp;
  for (const name of curMembers.filter((n) => !members.includes(n))) out.push(`interface ${name}`, '   no channel-group');
  for (const name of members) {
    const isMember = curMembers.includes(name);
    if (isMember && !lacpChanged) continue;
    out.push(`interface ${name}`);
    if (isMember) out.push('   no channel-group');
    out.push(`   channel-group ${id} mode ${lacp}`);
  }
  return out;
}

/** ops: {type:'interface', name, changes} | {type:'vlan', action, id, name} | {type:'lag', action, id, lacp, members, changes} */
export function buildCommands(ops, state) {
  if (!Array.isArray(ops) || !ops.length) throw new ValidationError('Keine Änderungen übergeben');
  if (ops.length > 100) throw new ValidationError('Zu viele Änderungen auf einmal');
  const known = new Set(state.ports.map((p) => p.name));
  const out = [];
  for (const op of ops) {
    if (op?.type === 'interface') out.push(...interfaceCommands(op, known));
    else if (op?.type === 'vlan') out.push(...vlanCommands(op));
    else if (op?.type === 'lag') out.push(...lagCommands(op, known, state.lags || []));
    else throw new ValidationError('Unbekannter Änderungstyp');
  }
  if (!out.length) throw new ValidationError('Die Änderungen ergeben keine Befehle');
  return out;
}
