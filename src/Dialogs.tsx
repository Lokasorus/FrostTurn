import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Check, Clipboard, ExternalLink, Pencil, Trash2, X, ZapOff } from 'lucide-react';
import { DEFAULT_SETTINGS, SLOT_MINUTES, clockText, type Command, type Outage, type PlanSettings, type PlanView, type Plot, type Slot } from './domain/model';
import type { DirectoryPlot } from './domain/workspace';

export function PanelDialog({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const trigger = document.activeElement;
    const element = dialog.current;
    element?.showModal();
    return () => {
      if (element?.open) element.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);
  return <dialog ref={dialog} className="dialog" aria-labelledby="dialog-title" onCancel={(event) => { event.preventDefault(); close(); }}>
    <header><h2 id="dialog-title">{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={close}><X size={22} /></button></header>
    {children}
  </dialog>;
}

function TimeField({ name, label, defaultValue, range }: { name: string; label: string; defaultValue: number; range: Slot }) {
  return <label>{label}<select name={name} defaultValue={defaultValue}>{Array.from({ length: (range.end - range.start) / SLOT_MINUTES + 1 }, (_, index) => range.start + index * SLOT_MINUTES).map((time) => <option value={time} key={time}>{clockText(time)} IST</option>)}</select></label>;
}

export function OutageForm({ plan, busy, submit }: { plan: PlanView; busy: boolean; submit: (command: Command) => void }) {
  const range = plan.settings ?? DEFAULT_SETTINGS;
  const [editing, setEditing] = useState<Outage>();
  const [resolving, setResolving] = useState<Outage>();
  const [clearing, setClearing] = useState('');
  const startsAt = editing?.start ?? range.start;
  const endsAt = editing?.end ?? Math.min(range.start + 30, range.end);
  function report(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (resolving) { submit({ type: 'resolve-outage', id: resolving.id, end: Number(fields.get('end')) }); return; }
    const end = Number(fields.get('end'));
    const outage = { start: Number(fields.get('start')), end, expectedRestore: end, reason: String(fields.get('reason')), note: String(fields.get('note') ?? '') };
    submit(editing ? { type: 'edit-outage', id: editing.id, outage } : { type: 'outage', outage });
  }

  return <>
    {!!plan.outages.length && <div className="recorded-outages"><h3>Recorded outages</h3>{plan.outages.map((outage) => <div key={outage.id}><span><strong>{outage.reason}</strong><small>{clockText(outage.start)}–{clockText(outage.end)} IST{outage.resolved ? ' · Resolved' : ''}</small></span><div className="outage-actions">
      {!outage.resolved && <><button className="button text-button" disabled={busy} onClick={() => { setEditing(outage); setResolving(undefined); }}>Edit</button><button className="button text-button" disabled={busy} onClick={() => { setResolving(outage); setEditing(undefined); }}>Resolve</button></>}
      <button className="button text-button danger" disabled={busy} onClick={() => clearing === outage.id ? submit({ type: 'clear-outage', id: outage.id }) : setClearing(outage.id)}>{clearing === outage.id ? 'Confirm removal' : 'Remove'}</button>
    </div></div>)}</div>}
    <p>{resolving ? 'Record when the pump came back online.' : 'Block the time the pump is offline. FrostTurn updates the draft schedule.'}</p>
    <form key={editing?.id ?? resolving?.id ?? 'new'} className="dialog-form" onSubmit={report}>
      {resolving ? <TimeField name="end" label="Actual restoration" defaultValue={resolving.end} range={range} /> : <>
        <div className="field-pair"><TimeField name="start" label="Outage starts" defaultValue={startsAt} range={range} /><TimeField name="end" label="Estimated restoration" defaultValue={endsAt} range={range} /></div>
        <label>Reason<select name="reason" defaultValue={editing?.reason}><option>Power cut</option><option>Pump maintenance</option><option>Water supply interrupted</option>{editing && !['Power cut', 'Pump maintenance', 'Water supply interrupted'].includes(editing.reason) && <option>{editing.reason}</option>}</select></label>
        <label>Note (optional)<input name="note" maxLength={120} defaultValue={editing?.note} /></label>
      </>}
      <button className="button primary" disabled={busy}><ZapOff size={17} />{busy ? 'Updating plan…' : resolving ? 'Confirm restoration' : editing ? 'Update outage' : 'Apply outage'}</button>
    </form>
    {(editing || resolving) && <button className="button text-button" disabled={busy} onClick={() => { setEditing(undefined); setResolving(undefined); }}>Cancel outage edit</button>}
  </>;
}

export function RequestForm({ plan, edited, directory, browse, busy, submit }: { plan: PlanView; edited?: Plot; directory?: DirectoryPlot; browse?: () => void; busy: boolean; submit: (command: Command) => void }) {
  const window = plan.settings ?? DEFAULT_SETTINGS;
  function addRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const directoryId = directory?.id ?? edited?.directoryId;
    const plot = { name: String(fields.get('name')), crop: String(fields.get('crop')), minutes: Number(fields.get('minutes')), deadline: Number(fields.get('deadline')), ...(directoryId ? { directoryId } : {}) };
    submit(edited ? { type: 'edit', id: edited.id, plot } : { type: 'add', plot });
  }
  return <form className="dialog-form" onSubmit={addRequest}>
    <p>Enter a plot name and the latest time it needs the pump. Use the deadline supplied by the grower or local adviser.</p>
    {browse && <button type="button" className="button secondary" onClick={browse}>Choose from directory</button>}
    <label>Plot name<input name="name" defaultValue={edited?.name ?? directory?.name} placeholder="Example: Canal Bend" required minLength={2} maxLength={42} /></label>
    <label>Crop<input name="crop" defaultValue={edited?.crop ?? directory?.crop} placeholder="Example: Mustard" required minLength={2} maxLength={30} /></label>
    <div className="field-pair"><label>Pump time<select name="minutes" defaultValue={edited?.minutes ?? directory?.minutes ?? 30}>{[15, 30, 45, 60, 75, 90, 105, 120].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}</select></label><TimeField name="deadline" label="Finish by" defaultValue={edited?.deadline ?? window.end} range={{ start: window.start + SLOT_MINUTES, end: window.end }} /></div>
    <button className="button primary" disabled={busy}>{busy ? 'Saving…' : edited ? 'Save request' : 'Add request'}</button>
  </form>;
}

export function SettingsForm({ settings, initialLocation, action, busy, submit }: { settings?: PlanSettings; initialLocation?: string; action?: string; busy: boolean; submit: (details: PlanSettings) => void }) {
  const hours = settings ?? DEFAULT_SETTINGS;
  const range = { start: 0, end: 24 * 60 };
  const [error, setError] = useState('');
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const start = Number(fields.get('start'));
    const end = Number(fields.get('end'));
    if (end <= start) { setError('The pump must close after it opens.'); return; }
    setError('');
    submit({ pump: String(fields.get('pump')), location: String(fields.get('location')), start, end });
  }
  return <form className="dialog-form" onSubmit={save}>
    <label>Pump name<input name="pump" required minLength={2} maxLength={50} defaultValue={settings?.pump} placeholder="Example: Community pump 01" /></label>
    <label>Village or area<input name="location" required minLength={2} maxLength={60} defaultValue={settings?.location ?? initialLocation} placeholder="Example: Bharatpur, Rajasthan" /></label>
    <div className="field-pair"><TimeField name="start" label="Pump opens" defaultValue={hours.start} range={range} /><TimeField name="end" label="Pump closes" defaultValue={hours.end} range={range} /></div>
    {error && <p className="error-banner" role="alert">{error}</p>}
    <button className="button primary" disabled={busy}>{busy ? 'Saving…' : action ?? (settings ? 'Save pump details' : 'Create schedule')}</button>
  </form>;
}

export function PlotDetails({ plan, plot, busy, submit, share, edit, fairness }: { plan: PlanView; plot: Plot; busy: boolean; submit: (command: Command) => void; share: () => Promise<string | null>; edit: () => void; fairness?: { missedYesterday: boolean; missedLast7Days: number } }) {
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const booking = plan.optimized.bookings.find((entry) => entry.plotId === plot.id);
  const completed = plan.completed.some((entry) => entry.plotId === plot.id);
  const closed = plan.status === 'COMPLETED';
  const canShare = !plan.status || plan.publishedVersion === plan.version;
  return <>
    <div className="detail-status"><strong>{completed ? 'Turn complete' : booking ? `${clockText(booking.start)}–${clockText(booking.end)} IST` : 'Needs backup'}</strong><span>{plot.crop} · {plot.minutes} min · Finish by {clockText(plot.deadline)} IST</span></div>
    <p>{booking ? 'Share the latest turn with this grower. The link shows only this plot.' : 'Share the missed turn and recorded outage so the grower can decide what to do.'}</p>
    {!canShare && <p className="step-label">Publish the schedule before creating a grower link.</p>}
    {fairness && <p className="step-label">{fairness.missedYesterday ? 'Missed yesterday. ' : ''}Missed {fairness.missedLast7Days} turn{fairness.missedLast7Days === 1 ? '' : 's'} in the past 7 days on this pump.</p>}
    <div className="detail-actions"><button className="button primary" disabled={busy || sharing || !canShare} onClick={async () => { setSharing(true); const url = await share(); if (url) setLink(url); setSharing(false); }}><ExternalLink size={16} />{sharing ? 'Creating link…' : 'Create grower link'}</button>
      {booking && !completed && !closed && <button className="button secondary" disabled={busy || !canShare} onClick={() => submit({ type: 'complete', id: plot.id })}><Check size={17} />Mark complete</button>}
      {!completed && !closed && <button className="button secondary" disabled={busy} onClick={edit}><Pencil size={16} />Edit request</button>}
      {!completed && !closed && <button className="button text-button danger" disabled={busy} onClick={() => { if (removing) submit({ type: 'remove', id: plot.id }); else setRemoving(true); }}><Trash2 size={17} />{removing ? 'Confirm removal' : 'Remove request'}</button>}</div>
    {link && <div className="share-result"><label htmlFor="grower-link">Grower link</label><input id="grower-link" readOnly value={link} onFocus={(event) => event.currentTarget.select()} /><div><button className="button secondary" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); } catch { const input = document.getElementById('grower-link') as HTMLInputElement | null; input?.focus(); input?.select(); } }}><Clipboard size={16} />{copied ? 'Copied' : 'Copy link'}</button><a className="button text-button" href={link} target="_blank" rel="noreferrer">Open grower view<ExternalLink size={15} /></a></div></div>}
  </>;
}
