import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clipboard, QrCode } from 'lucide-react';
import { operatorApi } from './client';
import { DialogActions, PanelDialog } from './Dialogs';
import { clockText } from './domain/model';
import type { InboxEntry, InboxPreview } from './domain/workflow';
import { QrImage } from './ShareTools';

const titles = {
  TURN_REQUEST: 'New turn request', ACKNOWLEDGE: 'Turn confirmed', REQUEST_DEFER: 'Move to tomorrow',
  REQUEST_SWAP: 'Swap request', REQUEST_HELP: 'Callback or help',
};
const statusText = { PENDING: 'Pending', APPROVED: 'Approved', DECLINED: 'Declined', WITHDRAWN: 'Withdrawn' };

export function Inbox({ token, date, pump, revision, changed }: { token: string; date: string; pump: string; revision: number; changed: () => void }) {
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');
  const [items, setItems] = useState<InboxEntry[]>([]);
  const [selected, setSelected] = useState<InboxEntry>();
  const [preview, setPreview] = useState<InboxPreview>();
  const [note, setNote] = useState('');
  const [directory, setDirectory] = useState(false);
  const [swap, setSwap] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let running = true;
    setLoading(true);
    void operatorApi(token, date, pump).inbox(filter).then(({ items }) => { if (running) setItems(items); })
      .catch((failure) => { if (running) setError((failure as Error).message); }).finally(() => { if (running) setLoading(false); });
    return () => { running = false; };
  }, [token, date, pump, revision, filter, reload]);

  async function decide(action: 'preview' | 'approve' | 'decline') {
    if (busy || !selected) return;
    setBusy(true);
    setError('');
    try {
      const result = await operatorApi(token, date, pump).inboxDecision({ action, id: selected.id, note, directory, ...(swap ? { swap } : {}),
        ...(action === 'approve' && preview ? { todayVersion: preview.todayVersion, tomorrowVersion: preview.tomorrowVersion } : {}) });
      if (action === 'preview') setPreview(result);
      else {
        setNotice(action === 'approve' ? 'Request approved.' : 'Request declined.');
        setSelected(undefined);
        setPreview(undefined);
        setReload((current) => current + 1);
        changed();
      }
    } catch (failure) { setError((failure as Error).message); if (action === 'approve') setPreview(undefined); }
    finally { setBusy(false); }
  }

  function select(item: InboxEntry) {
    setSelected(item);
    setNote('');
    setDirectory(false);
    setSwap('');
    setPreview(undefined);
    setError('');
  }
  return <section className="panel inbox-panel">
    <div className="inbox-toolbar"><label>Show requests<select value={filter} onChange={(event) => setFilter(event.target.value === 'all' ? 'all' : 'pending')}><option value="pending">Pending</option><option value="all">All</option></select></label></div>
    {notice && <p role="status">{notice}</p>}
    {!selected && error && <p className="error-banner" role="alert">{error}</p>}
    {loading && !items.length && <p role="status">Checking for requests…</p>}
    {!loading && !items.length && <p>No {filter === 'pending' ? 'pending ' : ''}requests for this pump and date.</p>}
    {(['TURN_REQUEST', 'responses'] as const).map((kind) => {
      const group = items.filter((entry) => kind === 'TURN_REQUEST' ? entry.kind === kind : entry.kind !== 'TURN_REQUEST');
      if (!group.length) return null;
      return <section key={kind} className="inbox-group"><h2>{kind === 'TURN_REQUEST' ? 'New turn requests' : 'Grower responses and changes'}</h2>
        <ul className="starter-plots">{group.map((entry) => <li key={entry.id}><div><strong>{entry.details?.name ?? titles[entry.kind]}</strong>
          <small>{entry.details ? `${entry.details.crop} · ${entry.details.minutes} min · by ${clockText(entry.details.deadline)}` : `Request ${entry.requestRef}`} · {statusText[entry.status]}</small></div>
          <button className="button secondary" onClick={() => select(entry)} aria-label={`Review ${entry.details?.name ?? titles[entry.kind]}`}>{entry.status === 'PENDING' ? 'Review' : 'Details'}</button>
        </li>)}</ul></section>;
    })}
    {selected && <PanelDialog title={titles[selected.kind]} close={() => { if (!busy) { setSelected(undefined); setError(''); } }}>
      {error && <p className="error-banner" role="alert">{error}</p>}
      <p>Request {selected.requestRef} · {statusText[selected.status]}</p>
      {selected.details && <p><strong>{selected.details.grower} · {selected.details.name}</strong><br />{selected.details.crop} · {selected.details.minutes} min · finish by {clockText(selected.details.deadline)} IST</p>}
      {(selected.message || selected.details?.note) && <p>{selected.message ?? selected.details?.note}</p>}
      {selected.note && <p>{selected.note}</p>}
      {selected.preferred && <p>Preferred time {clockText(selected.preferred.start)}–{clockText(selected.preferred.end)} IST</p>}
      {selected.status === 'PENDING' && <>
        <div className="dialog-form">
          {selected.kind === 'TURN_REQUEST' && <label className="check-field"><input type="checkbox" checked={directory} onChange={(event) => { setDirectory(event.target.checked); setPreview(undefined); }} />Save to grower directory</label>}
          <label>Reply note (optional)<textarea rows={2} maxLength={160} value={note} onChange={(event) => setNote(event.target.value)} /></label>
          <div className="detail-actions"><button className="button secondary" onClick={() => setNote('Today’s pump is full. Please try tomorrow.')}>Pump is full</button>
            <button className="button secondary" lang="hi" onClick={() => setNote('आज पंप की सभी बारियाँ भर गई हैं। कृपया कल कोशिश करें।')}>आज पंप भर गया है</button></div>
        </div>
        {preview && <div className="inbox-preview">
          <h3>Before and after</h3>
          <p>Scheduled turns <strong>{preview.before?.optimized.bookings.length ?? 0} → {preview.after.optimized.bookings.length}</strong></p>
          <ul>{preview.after.optimized.bookings.map((slot) => <li key={slot.plotId}>
            {preview.after.plots.find((plot) => plot.id === slot.plotId)?.name} · {clockText(slot.start)}–{clockText(slot.end)} IST
          </li>)}</ul>
          {preview.after.optimized.waiting.length > 0 && <p>Waiting after the change · {preview.after.plots.filter((plot) => preview.after.optimized.waiting.includes(plot.id)).map((plot) => plot.name).join(', ')}</p>}
          {preview.tomorrow && <p>Tomorrow’s draft · {preview.tomorrow.optimized.bookings.length} turns fit on {preview.tomorrow.date}.</p>}
          {preview.candidates && (preview.candidates.length > 0 ? <label>Compatible swap<select value={swap} onChange={(event) => setSwap(event.target.value)}><option value="">Choose a plot</option>
            {preview.candidates.map((candidate) => <option value={candidate.id} key={candidate.id}>{candidate.name} · {clockText(candidate.slot.start)} IST</option>)}</select></label> : <p>No compatible swap fits the deadlines and requested time.</p>)}
        </div>}
        <DialogActions>
          <button className="button secondary" disabled={busy} onClick={() => void decide('decline')}>Decline</button>
          {!preview || (selected.kind === 'REQUEST_SWAP' && swap) ? <button className="button secondary" disabled={busy} onClick={() => void decide('preview')}>{busy ? 'Working…' : 'Preview changes'}</button> : null}
          {preview && <button className="button primary" disabled={busy || (selected.kind === 'REQUEST_SWAP' && !swap)} onClick={() => void decide('approve')}>
            {selected.kind === 'REQUEST_DEFER' ? 'Approve and move to tomorrow' : selected.kind === 'REQUEST_HELP' ? 'Send reply' : 'Confirm and publish'}
          </button>}
        </DialogActions>
      </>}
    </PanelDialog>}
  </section>;
}

export function IntakeLink({ token, date, pump, close }: { token: string; date: string; pump: string; close: () => void }) {
  const [info, setInfo] = useState<{ enabled: boolean; code?: string }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [print, setPrint] = useState(false);
  const link = info?.enabled && info.code ? `${location.origin}/r/${info.code}` : '';
  useEffect(() => { void operatorApi(token, date, pump).intake().then(setInfo).catch((failure) => setError((failure as Error).message)); }, [token, date, pump]);
  useEffect(() => {
    if (!print) return;
    const finish = () => setPrint(false);
    window.addEventListener('afterprint', finish);
    const timer = window.setTimeout(() => window.print(), 50);
    return () => { window.clearTimeout(timer); window.removeEventListener('afterprint', finish); };
  }, [print]);
  async function toggle(action: 'enable' | 'disable' | 'rotate') {
    setBusy(true);
    setError('');
    try {
      const service = operatorApi(token, date, pump);
      await service.intakeAction(action);
      setInfo(await service.intake());
      setCopied(false);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  return <PanelDialog title="Pump intake link" close={close}>
    {error && <p className="error-banner" role="alert">{error}</p>}
    <p>Share this link to let growers send their own pump requests. Their requests appear in the Inbox.</p>
    {link && <div className="share-result"><label>Intake link<input value={link} readOnly onFocus={(event) => event.currentTarget.select()} /></label>
      <QrImage url={link} label="Pump intake QR code" /></div>}
    {print && link && createPortal(<article className="run-sheet"><h1>Request your pump turn</h1><p lang="hi">पंप की बारी के लिए क्यूआर कोड स्कैन करें।</p><QrImage url={link} label="Pump intake QR code" /></article>, document.body)}
    <DialogActions>
      {info && <button className="button primary" disabled={busy} onClick={() => void toggle(info.enabled ? 'disable' : 'enable')}>{info.enabled ? 'Disable intake' : 'Enable intake'}</button>}
      {link && <>
        <button className="button secondary" onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true)).catch(() => setError('Copy the link from the field above.'))}><Clipboard size={16} />{copied ? 'Copied' : 'Copy link'}</button>
        <button className="button secondary" onClick={() => setPrint(true)}><QrCode size={16} />Print QR</button>
        <button className="button secondary" disabled={busy} onClick={() => void toggle('rotate')}>Rotate code</button>
      </>}
    </DialogActions>
  </PanelDialog>;
}
