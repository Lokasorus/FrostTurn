import { useState } from 'react';
import { Check } from 'lucide-react';
import { growerWorkflow, type LiveTicket } from './client';
import { clockText } from './domain/model';
import { RequestCard } from './GrowerRequests';
import type { GrowerAction, RequestView } from './domain/workflow';

export function TicketActions({ token, view, hindi, offline, changed }: { token: string; view: LiveTicket; hindi: boolean; offline: boolean; changed: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [kind, setKind] = useState<GrowerAction>();
  const [note, setNote] = useState('');
  const [start, setStart] = useState(view.booking?.start ?? 360);
  const [end, setEnd] = useState(view.booking?.end ?? 1440);
  const [localStatus, setLocalStatus] = useState<RequestView>();
  const [confirmed, setConfirmed] = useState(false);
  const tr = (en: string, hi: string) => hindi ? hi : en;
  const request = view.currentRequest ?? localStatus;
  const affected = view.outages.length > 0 && (!view.booking || ['SHIFTED', 'MISSED'].includes(view.change ?? ''));
  const options = [
    { action: 'REQUEST_DEFER', label: tr('Request deferral to tomorrow', 'बारी कल करने का अनुरोध') },
    { action: 'REQUEST_SWAP', label: tr('Request a swap', 'बारी बदलने का अनुरोध') },
    { action: 'REQUEST_HELP', label: tr('Ask for callback or help', 'फ़ोन या मदद का अनुरोध') },
  ] as const;

  async function send(action: GrowerAction | 'WITHDRAW') {
    if (busy || offline) return;
    setBusy(true);
    setError(false);
    try {
      const result = await growerWorkflow.action(token, { action, note, ...(action === 'REQUEST_SWAP' ? { start, end } : {}) });
      if (result.request) setLocalStatus(result.request);
      if (result.confirmedAt) setConfirmed(true);
      setKind(undefined);
      setNote('');
      changed();
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  const time = (name: string, value: number, change: (next: number) => void) => <label>{name}<select value={value} onChange={(event) => change(Number(event.target.value))}>
    {Array.from({ length: 97 }, (_, i) => i * 15).map((i) => <option value={i} key={i}>{clockText(i)} IST</option>)}
  </select></label>;

  return <div className="ticket-actions">
    {request && <RequestCard request={request} hindi={hindi} withdraw={offline || busy ? undefined : () => void send('WITHDRAW')} />}
    <section className="panel decision-card" aria-labelledby="decision-title">
      <h2 id="decision-title">{tr('Choose what works for you', 'अपनी सुविधा के अनुसार चुनें')}</h2>
      {affected && <p>{tr('Your turn was affected by the pump outage.', 'पंप बंद होने से आपकी बारी पर असर पड़ा है।')}</p>}
      {view.deferredTo && <p>{tr('Your operator moved this request to tomorrow’s schedule.', 'संचालक ने आपका अनुरोध कल की सूची में डाल दिया है।')}</p>}
      {view.booking && (view.confirmedAt || confirmed) && <p className="confirmed-turn" role="status"><Check size={16} />{tr('Turn confirmed', 'आपकी बारी की पुष्टि हो गई')}</p>}
      {error && <p className="error-banner" role="alert">{tr('The request could not be saved. Refresh the ticket and try again.', 'अनुरोध सहेजा नहीं गया। पर्ची फिर से खोलकर कोशिश करें।')}</p>}
      {offline && <p>{tr('Reconnect to send a request.', 'अनुरोध भेजने के लिए इंटरनेट से जुड़ें।')}</p>}
      {!offline && !view.completed && !view.deferredTo && <div className="grower-actions">
        {view.booking && !view.confirmedAt && !confirmed && <button className="button primary" disabled={busy} onClick={() => void send('ACKNOWLEDGE')}>{tr('Confirm my turn', 'मेरी बारी की पुष्टि करें')}</button>}
        {request?.status !== 'PENDING' && options.map((option) => option.action === 'REQUEST_SWAP' && !view.booking ? null : <button className="button secondary" key={option.action} disabled={busy} onClick={() => setKind(option.action)}>{option.label}</button>)}
      </div>}
      {kind && <form className="dialog-form" onSubmit={(event) => { event.preventDefault(); void send(kind); }}>
        {kind === 'REQUEST_SWAP' && <div className="field-pair">{time(tr('Preferred start', 'पसंदीदा शुरू होने का समय'), start, setStart)}{time(tr('Preferred end', 'पसंदीदा खत्म होने का समय'), end, setEnd)}</div>}
        <label>{tr('Note (optional)', 'संदेश (वैकल्पिक)')}<textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} maxLength={160} /></label>
        <div className="detail-actions"><button className="button primary" disabled={busy || offline || (kind === 'REQUEST_SWAP' && start >= end)}>{tr('Send to operator', 'संचालक को भेजें')}</button>
          <button className="button secondary" onClick={() => setKind(undefined)} type="button">{tr('Cancel', 'रद्द करें')}</button></div>
      </form>}
    </section>
  </div>;
}
