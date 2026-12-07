// Liest den Live-Zustand des Switches und baut daraus ein Modell für die Oberfläche.
import { showJson, showJsonMulti, showText } from './eos.js';

// ---------- Hilfen ----------

export function expandVlanList(text) {
  // "1,10-12" -> Set {1,10,11,12}; "all" -> null (alle)
  const s = String(text || '').trim();
  if (!s || s === 'none') return new Set();
  if (s === 'all' || s === 'ALL') return null;
  const out = new Set();
  for (const part of s.split(',')) {
    const [a, b] = part.split('-').map((x) => parseInt(x, 10));
    if (Number.isNaN(a)) continue;
    const end = b === undefined || Number.isNaN(b) ? a : b;
    for (let v = a; v <= end; v++) out.add(v);
  }
  return out;
}

function portSort(a, b) {
  const pa = a.replace('Ethernet', '').split('/').map(Number);
  const pb = b.replace('Ethernet', '').split('/').map(Number);
  return pa[0] - pb[0] || (pa[1] || 0) - (pb[1] || 0);
}

/** Running-Config parsen: Interface-Blöcke und VLANs. Gibt nichts Sicherheitsrelevantes zurück. */
export function parseRunningConfig(text) {
  const lines = text.split('\n');
  const interfaces = {};
  const lagConf = {};
  const vlanRanges = [];
  const vlanNames = {};
  let qsfpDefault = '4x10G';
  let stpMode = null;
  let hostname = null;
  let cur = null; // {type, key}
  for (const raw of lines) {
    if (raw.startsWith('!') || !raw.trim()) { if (!raw.startsWith(' ')) cur = null; continue; }
    const indented = raw.startsWith(' ');
    const line = raw.trim();
    if (!indented) {
      cur = null;
      let m;
      if ((m = line.match(/^interface (Ethernet\d+(?:\/\d+)?)$/))) {
        cur = { type: 'if', key: m[1] };
        interfaces[m[1]] = { description: '', shutdown: false, speed: null, mtu: null, portfast: false,
          mode: 'access', accessVlan: 1, nativeVlan: 1, allowedVlans: 'all', extra: [] };
      } else if ((m = line.match(/^interface Port-Channel(\d+)$/))) {
        cur = { type: 'lag', key: Number(m[1]) };
        lagConf[cur.key] = { description: '', shutdown: false, mode: 'access', accessVlan: 1, nativeVlan: 1, allowedVlans: 'all' };
      } else if ((m = line.match(/^vlan ([\d,-]+)$/))) {
        cur = { type: 'vlan', key: m[1] };
        vlanRanges.push(m[1]);
      } else if ((m = line.match(/^transceiver qsfp default-mode (\S+)/))) {
        qsfpDefault = m[1];
      } else if ((m = line.match(/^spanning-tree mode (\S+)/))) {
        stpMode = m[1];
      } else if ((m = line.match(/^hostname (\S+)/))) {
        hostname = m[1];
      }
      continue;
    }
    if (!cur) continue;
    if (cur.type === 'if') {
      const i = interfaces[cur.key];
      let m;
      if ((m = line.match(/^description (.*)$/))) i.description = m[1];
      else if (line === 'shutdown') i.shutdown = true;
      else if ((m = line.match(/^speed (.*)$/))) i.speed = m[1];
      else if ((m = line.match(/^mtu (\d+)$/))) i.mtu = Number(m[1]);
      else if (line === 'spanning-tree portfast') i.portfast = true;
      else if ((m = line.match(/^switchport mode (\S+)/))) i.mode = m[1];
      else if ((m = line.match(/^switchport access vlan (\d+)/))) i.accessVlan = Number(m[1]);
      else if ((m = line.match(/^switchport trunk native vlan (\d+)/))) i.nativeVlan = Number(m[1]);
      else if ((m = line.match(/^switchport trunk allowed vlan (.*)$/))) i.allowedVlans = m[1];
      else if ((m = line.match(/^channel-group (\d+) mode (\S+)/))) i.lag = { id: Number(m[1]), lacp: m[2] };
      else i.extra.push(line);
    } else if (cur.type === 'lag') {
      const i = lagConf[cur.key];
      let m;
      if ((m = line.match(/^description (.*)$/))) i.description = m[1];
      else if (line === 'shutdown') i.shutdown = true;
      else if ((m = line.match(/^switchport mode (\S+)/))) i.mode = m[1];
      else if ((m = line.match(/^switchport access vlan (\d+)/))) i.accessVlan = Number(m[1]);
      else if ((m = line.match(/^switchport trunk native vlan (\d+)/))) i.nativeVlan = Number(m[1]);
      else if ((m = line.match(/^switchport trunk allowed vlan (.*)$/))) i.allowedVlans = m[1];
    } else if (cur.type === 'vlan') {
      const m = line.match(/^name (.*)$/);
      if (m) for (const v of expandVlanList(cur.key)) vlanNames[v] = m[1];
    }
  }
  const vlanSet = new Set([1]);
  for (const r of vlanRanges) for (const v of expandVlanList(r)) vlanSet.add(v);
  return { interfaces, lagConf, vlanSet, vlanRanges, vlanNames, qsfpDefault, stpMode, hostname };
}

/** Kompakte Bereichsschreibweise: [1,2,3,5] -> "1-3,5" */
export function compactVlans(list) {
  const a = [...list].sort((x, y) => x - y);
  const out = [];
  for (let i = 0; i < a.length; i++) {
    let j = i;
    while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
    out.push(i === j ? `${a[i]}` : `${a[i]}-${a[j]}`);
    i = j;
  }
  return out.join(',');
}

// ---------- Zustand ----------

let cache = { at: 0, data: null, promise: null };
const TTL = 4000;
// Die Konfiguration ist teuer zu lesen (running-config ~5 s, diffs ~8 s): eigener, längerer Cache.
let confCache = { at: 0, conf: null, unsaved: false, promise: null };
const CONF_TTL = 60000;

function loadConf() {
  if (confCache.promise) return confCache.promise;
  confCache.promise = Promise.all([showText('show running-config'), showText('show running-config diffs')])
    .then(([rc, diffs]) => {
      confCache = { at: Date.now(), conf: parseRunningConfig(rc), unsaved: diffs.trim().length > 0, promise: null };
      return confCache;
    })
    .catch((e) => { confCache.promise = null; throw e; });
  return confCache.promise;
}

async function getConf() {
  if (!confCache.conf) return loadConf();
  if (Date.now() - confCache.at > CONF_TTL) loadConf().catch(() => {}); // im Hintergrund auffrischen
  return confCache;
}

export async function getState({ force = false } = {}) {
  if (!force && cache.data && Date.now() - cache.at < TTL) return cache.data;
  if (cache.promise) return cache.promise;
  cache.promise = buildState().then((d) => { cache = { at: Date.now(), data: d, promise: null }; return d; })
    .catch((e) => { cache.promise = null; throw e; });
  return cache.promise;
}

/** Nach einer Änderung: Status und Konfiguration sofort neu lesen. */
export async function invalidate() {
  cache.at = 0;
  confCache.at = 0;
  await loadConf().catch(() => {});
}

async function buildState() {
  const [[version, status, ifs, sw, errs, lldp, mac], cc] = await Promise.all([
    showJsonMulti([
      'show version',
      'show interfaces status',
      'show interfaces',
      'show interfaces switchport',
      'show interfaces counters errors',
      'show lldp neighbors',
      'show mac address-table',
    ]),
    getConf(),
  ]);
  const conf = cc.conf;

  const macCount = {};
  for (const e of mac.unicastTable?.tableEntries || []) macCount[e.interface] = (macCount[e.interface] || 0) + 1;
  const neighbors = {};
  for (const n of lldp.lldpNeighbors || []) neighbors[n.port] = { device: n.neighborDevice, port: n.neighborPort };

  const names = new Set([...Object.keys(status.interfaceStatuses || {}), ...Object.keys(conf.interfaces)]);
  const ports = [];
  for (const name of [...names].filter((n) => n.startsWith('Ethernet')).sort(portSort)) {
    const st = status.interfaceStatuses?.[name] || {};
    const it = ifs.interfaces?.[name] || {};
    const sp = sw.switchports?.[name]?.switchportInfo || {};
    const c = conf.interfaces[name] || {};
    const er = errs.interfaceErrorCounters?.[name] || {};
    const [num, lane] = name.replace('Ethernet', '').split('/').map(Number);
    const qsfp = num >= 49;
    const stats = it.interfaceStatistics || {};
    const cnt = it.interfaceCounters || {};
    ports.push({
      name,
      short: name.replace('Ethernet', 'Et'),
      number: num,
      lane: lane || null,
      kind: qsfp ? 'qsfp' : 'rj45',
      type: st.interfaceType || it.hardware || '',
      link: st.linkStatus || it.interfaceStatus || 'unknown', // connected | notconnect | disabled | errdisabled | inactive
      speedBps: it.bandwidth || st.bandwidth || 0,
      duplex: it.duplex || st.duplex || '',
      autoneg: it.autoNegotiate || '',
      mtuOper: it.mtu || null,
      mac: it.physicalAddress || '',
      lastChange: it.lastStatusChangeTimestamp || null,
      rates: { inBps: stats.inBitsRate || 0, outBps: stats.outBitsRate || 0, inPps: stats.inPktsRate || 0, outPps: stats.outPktsRate || 0 },
      counters: {
        inOctets: cnt.inOctets || 0, outOctets: cnt.outOctets || 0,
        inErrors: cnt.totalInErrors ?? er.inErrors ?? 0, outErrors: cnt.totalOutErrors ?? er.outErrors ?? 0,
        fcs: er.fcsErrors || 0, inDiscards: cnt.inDiscards || 0, outDiscards: cnt.outDiscards || 0,
        linkChanges: cnt.linkStatusChanges || 0,
      },
      oper: {
        mode: sp.mode || st.vlanInformation?.interfaceMode || '',
        accessVlan: sp.accessVlanId ?? null,
        nativeVlan: sp.trunkingNativeVlanId ?? null,
        allowedVlans: sp.trunkAllowedVlans ?? null,
      },
      config: {
        description: c.description ?? st.description ?? '',
        shutdown: !!c.shutdown,
        speed: c.speed || null,
        mtu: c.mtu || null,
        portfast: !!c.portfast,
        mode: c.mode || 'access',
        accessVlan: c.accessVlan ?? 1,
        nativeVlan: c.nativeVlan ?? 1,
        allowedVlans: c.allowedVlans ?? 'all',
      },
      lag: c.lag || null,
      neighbor: neighbors[name] || null,
      macCount: macCount[name] || 0,
    });
  }

  const lagIds = new Set(Object.keys(conf.lagConf).map(Number));
  for (const p of ports) if (p.lag) lagIds.add(p.lag.id);
  const lags = [...lagIds].sort((a, b) => a - b).map((id) => {
    const name = `Port-Channel${id}`;
    const st = status.interfaceStatuses?.[name] || {};
    const it = ifs.interfaces?.[name] || {};
    const members = ports.filter((p) => p.lag?.id === id);
    return {
      id, name,
      config: conf.lagConf[id] || null,
      lacp: members[0]?.lag.lacp || null,
      link: st.linkStatus || it.interfaceStatus || 'unknown',
      speedBps: it.bandwidth || st.bandwidth || 0,
      members: members.map((p) => ({ name: p.name, short: p.short, link: p.link, speedBps: p.speedBps })),
    };
  });

  const namedVlans = Object.entries(conf.vlanNames).map(([id, name]) => ({ id: Number(id), name }))
    .sort((a, b) => a.id - b.id);

  return {
    fetchedAt: Date.now(),
    system: {
      model: version.modelName,
      version: version.version,
      serial: version.serialNumber,
      systemMac: version.systemMacAddress,
      hardwareRevision: version.hardwareRevision,
      uptime: version.uptime,
      memTotal: version.memTotal,
      memFree: version.memFree,
      hostname: conf.hostname,
      stpMode: conf.stpMode,
      qsfpDefault: conf.qsfpDefault,
    },
    unsaved: cc.unsaved,
    configReadAt: cc.at,
    ports,
    lags,
    vlans: {
      count: conf.vlanSet.size,
      ranges: compactVlans(conf.vlanSet),
      named: namedVlans,
    },
  };
}

export async function getMacTable() {
  const mac = await showJson('show mac address-table');
  return (mac.unicastTable?.tableEntries || []).map((e) => ({
    mac: e.macAddress, vlan: e.vlanId, port: e.interface, type: e.entryType, moves: e.moves, lastMove: e.lastMove,
  }));
}

export async function getLldp() {
  const l = await showJson('show lldp neighbors detail');
  const out = [];
  for (const [port, v] of Object.entries(l.lldpNeighbors || {})) {
    for (const n of v.lldpNeighborInfo || []) {
      out.push({
        port,
        systemName: n.systemName || '',
        chassisId: n.chassisId || '',
        portId: n.neighborInterfaceInfo?.interfaceId || '',
        portDescription: n.neighborInterfaceInfo?.interfaceDescription || '',
        systemDescription: n.systemDescription || '',
        mgmt: (n.managementAddresses || []).map((a) => a.address).join(', '),
        ttl: n.ttl,
      });
    }
  }
  return out;
}

export async function getEnvironment() {
  const [temp, power, cool] = await Promise.all([
    showJson('show environment temperature').catch(() => null),
    showJson('show environment power').catch(() => null),
    showJson('show environment cooling').catch(() => null),
  ]);
  const temps = [];
  for (const s of temp?.tempSensors || []) temps.push({ name: s.description || s.name, current: s.currentTemperature, max: s.overheatThreshold, alert: s.inAlertState });
  for (const slot of temp?.powerSupplySlots || []) for (const s of slot.tempSensors || []) temps.push({ name: `${slot.relPos ? 'PSU ' + slot.relPos : 'PSU'}: ${s.description || s.name}`, current: s.currentTemperature, max: s.overheatThreshold, alert: s.inAlertState });
  const psus = Object.entries(power?.powerSupplies || {}).map(([id, p]) => ({
    id, model: p.modelName, state: p.state, inputVoltage: p.inputVoltage, outputPower: p.outputPower, capacity: p.capacity,
  }));
  const fans = [];
  for (const tray of cool?.fanTraySlots || []) for (const f of tray.fans || []) fans.push({ name: f.label, status: f.status, speed: f.actualSpeed });
  for (const slot of cool?.powerSupplySlots || []) for (const f of slot.fans || []) fans.push({ name: f.label, status: f.status, speed: f.actualSpeed });
  return {
    temperatureStatus: temp?.systemStatus, coolingStatus: cool?.systemStatus, ambient: cool?.ambientTemperature,
    airflow: cool?.airflowDirection, temps, psus, fans,
  };
}

export async function getLogs(lines = 200) {
  const n = Math.min(Math.max(Number(lines) || 200, 10), 2000);
  const out = await showText(`show logging ${n}`);
  return out.split('\n').filter((l) => l.trim());
}
