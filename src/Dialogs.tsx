import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Check, Clipboard, ExternalLink, Trash2, X, ZapOff } from 'lucide-react';
import { SLOT_MINUTES, WINDOW_END, WINDOW_START, clockText, type Command, type PlanView, type Plot } from './domain/model';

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

function TimeField({ name, label, defaultValue }: { name: string; label: string; defaultValue: number }) {
  return <label>{label}<select name={name} defaultValue={defaultValue}>{Array.from({ length: (WINDOW_END - WINDOW_START) / SLOT_MINUTES + 1 }, (_, index) => WINDOW_START + index * SLOT_MINUTES).map((time) => <option value={time} key={time}>{clockText(time)} IST</option>)}</select></label>;
}

export function OutageForm({ plan, busy, submit }: { plan: PlanView; busy: boolean; submit: (command: Command) => void }) {
  function report(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    submit({ type: 'outage', outage: { start: Number(fields.get('start')), end: Number(fields.get('end')), reason: String(fields.get('reason')) } });
  }

  return <>
    {!!plan.outages.length && <div className="recorded-outages"><h3>Recorded outages</h3>{plan.outages.map((outage) => <div key={outage.id}><span><strong>{outage.reason}</strong><small>{clockText(outage.start)}–{clockText(outage.end)} IST</small></span><button className="icon-button" disabled={busy} aria-label={`Remove outage ${clockText(outage.start)} to ${clockText(outage.end)}`} onClick={() => submit({ type: 'clear-outage', id: outage.id })}><Trash2 size={17} /></button></div>)}</div>}
    <p>Block the time the pump is offline. FrostTurn will update the remaining turns.</p>
    <form className="dialog-form" onSubmit={report}>
      <div className="field-pair"><TimeField name="start" label="Power cut starts" defaultValue={1035} /><TimeField name="end" label="Power returns" defaultValue={1110} /></div>
      <label>Reason<select name="reason"><option>Power cut</option><option>Pump maintenance</option><option>Water supply interrupted</option></select></label>
      <button className="button primary" disabled={busy}><ZapOff size={17} />{busy ? 'Updating plan…' : 'Apply outage'}</button>
    </form>
  </>;
}

export function RequestForm({ busy, submit }: { busy: boolean; submit: (command: Command) => void }) {
  function addRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    submit({ type: 'add', plot: { name: String(fields.get('name')), crop: String(fields.get('crop')), minutes: Number(fields.get('minutes')), deadline: Number(fields.get('deadline')) } });
  }
  return <form className="dialog-form" onSubmit={addRequest}>
    <p>Enter a plot name and the latest time it needs the pump. Use the deadline supplied by the grower or local adviser.</p>
    <label>Plot name<input name="name" placeholder="Example: Canal Bend" required minLength={2} maxLength={42} /></label>
    <label>Crop<input name="crop" placeholder="Example: Mustard" required minLength={2} maxLength={30} /></label>
    <div className="field-pair"><label>Pump time<select name="minutes" defaultValue="30">{[15, 30, 45, 60, 75, 90, 105, 120].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}</select></label><TimeField name="deadline" label="Finish by" defaultValue={1200} /></div>
    <button className="button primary" disabled={busy}>{busy ? 'Adding…' : 'Add request'}</button>
  </form>;
}

export function PlotDetails({ plan, plot, busy, submit, share }: { plan: PlanView; plot: Plot; busy: boolean; submit: (command: Command) => void; share: () => Promise<string | null> }) {
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const booking = plan.optimized.bookings.find((entry) => entry.plotId === plot.id);
  const completed = plan.completed.some((entry) => entry.plotId === plot.id);
  return <>
    <div className="detail-status"><strong>{completed ? 'Turn complete' : booking ? `${clockText(booking.start)}–${clockText(booking.end)} IST` : 'Needs backup'}</strong><span>{plot.crop} · {plot.minutes} min · Finish by {clockText(plot.deadline)} IST</span></div>
    <p>{booking ? 'Share the latest turn with this grower. The link shows only this plot.' : 'There is no available turn before this deadline. Share the status so the grower can contact the operator.'}</p>
    <div className="detail-actions"><button className="button primary" disabled={busy || sharing} onClick={async () => { setSharing(true); const url = await share(); if (url) setLink(url); setSharing(false); }}><ExternalLink size={16} />{sharing ? 'Creating link…' : 'Create grower link'}</button>
      {booking && !completed && <button className="button secondary" disabled={busy} onClick={() => submit({ type: 'complete', id: plot.id })}><Check size={17} />Mark complete</button>}
      {!completed && <button className="button text-button danger" disabled={busy} onClick={() => submit({ type: 'remove', id: plot.id })}><Trash2 size={17} />Remove request</button>}</div>
    {link && <div className="share-result"><label htmlFor="grower-link">Grower link</label><input id="grower-link" readOnly value={link} onFocus={(event) => event.currentTarget.select()} /><div><button className="button secondary" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); } catch { const input = document.getElementById('grower-link') as HTMLInputElement | null; input?.focus(); input?.select(); } }}><Clipboard size={16} />{copied ? 'Copied' : 'Copy link'}</button><a className="button text-button" href={link} target="_blank" rel="noreferrer">Open grower view<ExternalLink size={15} /></a></div></div>}
  </>;
}
