import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { Icon } from './Icons.jsx';

// prepare (Session auf dem Switch, echter Diff) -> Anwenden (commit) oder Verwerfen (abort).
export default function ConfirmChange({ ops, title, onClose }) {
  const [phase, setPhase] = useState('preparing');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const sessionRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    api.post('/api/config/prepare', { ops })
      .then((d) => {
        if (cancelled) { api.post('/api/config/abort', { session: d.session }); return; }
        sessionRef.current = d.session; setData(d); setPhase('ready');
      })
      .catch((e) => { if (!cancelled) { setError({ message: e.message, errors: e.body?.errors, commands: e.body?.commands }); setPhase('error'); } });
    return () => { cancelled = true; };
  }, [ops]);

  async function cancel() {
    if (sessionRef.current) await api.post('/api/config/abort', { session: sessionRef.current }).catch(() => {});
    onClose('cancelled');
  }
  async function commit() {
    setPhase('committing');
    try {
      await api.post('/api/config/commit', { session: sessionRef.current });
      sessionRef.current = null;
      onClose('committed');
    } catch (e) {
      sessionRef.current = null;
      setError({ message: e.message, errors: e.body?.errors }); setPhase('error');
    }
  }

  const diffLines = (data?.diff || '').split('\n').filter((l) => !/^(---|\+\+\+|@@)/.test(l));

  return (
    <div className="dialog-bg">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="chg-title">
        <div className="dialog-head">
          <h3 id="chg-title">{title}</h3>
          {phase !== 'committing' && <button className="icon-btn" onClick={phase === 'error' ? () => onClose('error') : cancel} aria-label="Schließen"><Icon name="close" /></button>}
        </div>
        <div className="dialog-body">
          {phase === 'preparing' && <p><span className="spinner" /> Der Switch prüft die Befehle in einer Konfigurations-Session. Noch ist nichts aktiv.</p>}
          {(phase === 'ready' || phase === 'committing') && data && (
            <>
              <div className="step-label">Befehle an den Switch</div>
              <pre className="code">{data.commands.join('\n')}</pre>
              <div className="step-label">Änderung an der laufenden Konfiguration</div>
              <pre className="code">{diffLines.length ? diffLines.map((l, i) => (
                <span key={i} className={l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : ''}>{l}{'\n'}</span>
              )) : 'Keine Änderung'}</pre>
              <div className="banner info"><Icon name="info" size={18} /><span>Nach „Anwenden“ ist die Änderung sofort aktiv, aber noch nicht gespeichert. Gespeichert wird über „Konfiguration speichern“ oben rechts.</span></div>
            </>
          )}
          {phase === 'error' && error && (
            <>
              <div className="banner err" style={{ marginBottom: 12 }}><Icon name="warn" size={18} /><span><strong>{error.message}</strong></span></div>
              {error.errors?.length > 0 && <><div className="step-label">Meldung des Switches</div><pre className="code">{error.errors.join('\n')}</pre></>}
              {error.commands && <><div className="step-label">Gesendete Befehle</div><pre className="code">{error.commands.join('\n')}</pre></>}
            </>
          )}
        </div>
        <div className="dialog-foot">
          {phase === 'error'
            ? <button className="btn primary" onClick={() => onClose('error')}>Schließen</button>
            : <>
              <button className="btn" disabled={phase === 'committing'} onClick={cancel}>Verwerfen</button>
              <button className="btn primary" disabled={phase !== 'ready'} onClick={commit}>{phase === 'committing' ? <><span className="spinner" /> Wende an…</> : 'Anwenden'}</button>
            </>}
        </div>
      </div>
    </div>
  );
}
