import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Droplets } from 'lucide-react';
import { ApiError, growerWorkflow } from './client';
import { clockText, dateText, todayInIndia } from './domain/model';
import { addDays } from './domain/workspace';
import type { IntakeDetails, RequestStatus, RequestView } from './domain/workflow';
import { useLiveSync } from './hooks/useLiveSync';
import { LiveStatus } from './LiveStatus';

const lastReceipt = 'frostturn-last-receipt';
export function savedReceipt() {
  try { return localStorage.getItem(lastReceipt); } catch { return null; }
}

export function LanguageToggle({ hindi, change }: { hindi: boolean; change: (value: boolean) => void }) {
  return <div className="language" aria-label={hindi ? 'भाषा' : 'Language'}>
    <button type="button" aria-pressed={!hindi} onClick={() => change(false)}>English</button>
    <button type="button" lang="hi" aria-pressed={hindi} onClick={() => change(true)}>हिन्दी</button>
  </div>;
}

function PublicSurface({ hindi, change, children }: { hindi: boolean; change: (value: boolean) => void; children: ReactNode }) {
  useEffect(() => {
    const previous = document.documentElement.lang;
    document.documentElement.lang = hindi ? 'hi' : 'en';
    return () => { document.documentElement.lang = previous; };
  }, [hindi]);
  return <main className="grower public-request" lang={hindi ? 'hi' : 'en'}>
    <header className="grower-top"><a className="brand" href="/"><span className="brand-mark"><Droplets size={19} /></span>FrostTurn</a><LanguageToggle hindi={hindi} change={change} /></header>
    <div className="grower-content">{children}</div>
  </main>;
}

const preferHindi = () => new URLSearchParams(location.search).get('lang') === 'hi' || navigator.language.startsWith('hi');
const isExpired = (failure: unknown) => failure instanceof ApiError && failure.status === 404;
export const expiredMessage = (hindi: boolean) => hindi
  ? 'यह लिंक समाप्त हो गया है या बदल दिया गया है। आज का नया लिंक अपने पंप संचालक से माँगें।'
  : 'This link has expired or been replaced. Ask your pump operator for today’s link.';

export function Intake({ code }: { code: string }) {
  const [hindi, setHindi] = useState(preferHindi);
  const tr = (en: string, hi: string) => hindi ? hi : en;
  const today = todayInIndia();
  const [date, setDate] = useState(today);
  const [info, setInfo] = useState<IntakeDetails>();
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const attempt = useRef<{ key: string; payload: string } | undefined>(undefined);
  useEffect(() => {
    let active = true;
    setInfo(undefined);
    setError('');
    if (!date) return;
    void growerWorkflow.intake(code, date).then((result) => { if (active) { setInfo(result); setUnavailable(false); } })
      .catch((failure) => { if (active) { setUnavailable(isExpired(failure)); setError(isExpired(failure) ? 'closed' : 'load'); } });
    return () => { active = false; };
  }, [code, date, reload]);
  const selectTimes = info ? Array.from({ length: (info.hours.end - info.hours.start) / 15 }, (_, i) => info.hours.start + (i + 1) * 15) : [];
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    const input = Object.fromEntries(new FormData(event.currentTarget));
    const data = { ...input, date, minutes: Number(input.minutes), deadline: Number(input.deadline), language: hindi ? 'hi' : 'en' };
    const payload = JSON.stringify(data);
    if (attempt.current?.payload !== payload) attempt.current = { payload, key: crypto.randomUUID() };
    try {
      const { receipt } = await growerWorkflow.submit(code, data, attempt.current.key);
      const next = `/request-status/${receipt}${hindi ? '?lang=hi' : ''}`;
      try { localStorage.setItem(lastReceipt, next); } catch { /* The receipt can still be opened directly. */ }
      location.assign(next);
    } catch (failure) {
      if (isExpired(failure)) setUnavailable(true);
      else setError(failure instanceof ApiError ? failure.code ?? 'send' : 'send');
    } finally { setBusy(false); }
  }
  const errorTexts: Record<string, string> = {
    load: tr('Could not load pump hours. Check your connection.', 'पंप का समय नहीं खुला। इंटरनेट कनेक्शन जाँचें।'),
    HOURS: tr('The pump time must fit before your deadline and within opening hours.', 'पंप का समय अंतिम समय से पहले और खुले घंटों के भीतर होना चाहिए।'),
    QUEUE_FULL: tr('This date has 25 requests in review. Choose another date.', 'इस दिन के 25 अनुरोध समीक्षा में हैं। कोई दूसरा दिन चुनें।'),
    SCHEDULE_CLOSED: tr('This date is closed. Choose another date.', 'इस दिन की सूची बंद है। दूसरा दिन चुनें।'),
  };
  return <PublicSurface hindi={hindi} change={setHindi}>
    <h1>{tr('Request a pump turn', 'पंप की बारी माँगें')}</h1>
    {unavailable ? <p className="error-banner" role="alert">{expiredMessage(hindi)}</p> : <>
      <label className="public-date">{tr('Schedule date (IST)', 'बारी की तारीख (भारतीय समय)')}<input type="date" value={date} min={today} max={addDays(today, 14)} onChange={(event) => event.target.value && setDate(event.target.value)} required /></label>
      {!info && !error && <p role="status">{tr('Loading pump hours…', 'पंप का समय खुल रहा है…')}</p>}
      {info && <div className="intake-notice"><strong>{info.pump}</strong> · {clockText(info.hours.start)}–{clockText(info.hours.end)} IST
        <p>{info.outage ? tr('An outage is recorded for this date.', 'इस दिन पंप बंद रहने की जानकारी दर्ज है।') : tr('Pump requests are open.', 'बारी के लिए अनुरोध लिए जा रहे हैं।')}</p></div>}
      {error && <p className="error-banner" role="alert">{errorTexts[error] ?? tr('The request could not be sent. Check the fields and try again.', 'अनुरोध नहीं भेजा गया। जानकारी जाँचकर फिर कोशिश करें।')}</p>}
      {!info && error && <button className="button secondary" onClick={() => setReload(reload + 1)}>{tr('Try again', 'फिर कोशिश करें')}</button>}
      {info && <form className="dialog-form panel public-form" onSubmit={(event) => void submit(event)}>
        <label>{tr('Grower name', 'किसान का नाम')}<input name="grower" minLength={2} maxLength={60} required /></label>
        <label>{tr('Plot label', 'खेत का नाम')}<input name="name" minLength={2} maxLength={42} required /></label>
        <label>{tr('Crop', 'फ़सल')}<input name="crop" minLength={2} maxLength={30} required /></label>
        <div className="field-pair"><label>{tr('Pump time', 'पंप का समय')}<select name="minutes" defaultValue={30}>{Array.from({ length: 16 }, (_, i) => (i + 1) * 15).map((minutes) => <option value={minutes} key={minutes}>{minutes} {tr('minutes', 'मिनट')}</option>)}</select></label>
          <label>{tr('Finish by (IST)', 'इस समय तक पूरा करें')}<select name="deadline" key={date} defaultValue={info.hours.end}>{selectTimes.map((minute) => <option value={minute} key={minute}>{clockText(minute)} IST</option>)}</select></label></div>
        <label>{tr('Phone (optional)', 'फ़ोन (वैकल्पिक)')}<input type="tel" name="phone" inputMode="tel" pattern="([6-9][0-9]{9}|[+][1-9][0-9]{7,14})" /></label>
        <label>{tr('Note (optional)', 'संदेश (वैकल्पिक)')}<textarea name="note" rows={2} maxLength={160} /></label>
        <label className="honey-field" aria-hidden="true">Website<input tabIndex={-1} name="website" autoComplete="off" /></label>
        <button className="button primary" disabled={busy}>{busy ? tr('Sending…', 'भेज रहे हैं…') : tr('Send request', 'अनुरोध भेजें')}</button>
      </form>}
      {savedReceipt() && <a className="sample-link" href={savedReceipt() ?? '/'}>{tr('Reopen my last request', 'मेरा पिछला अनुरोध देखें')}</a>}
    </>}
  </PublicSurface>;
}

export function RequestCard({ request, hindi, withdraw }: { request: RequestView; hindi: boolean; withdraw?: () => void }) {
  const tr = (en: string, hi: string) => hindi ? hi : en;
  const states: Record<RequestStatus, string> = {
    PENDING: request.kind === 'TURN_REQUEST' ? tr('Sent to operator — waiting for review', 'संचालक को भेजा गया — समीक्षा बाकी है') : tr('Pending review', 'समीक्षा बाकी है'),
    APPROVED: request.movedTo ? tr('Approved — moved to tomorrow', 'मंज़ूर — बारी कल कर दी गई है') : request.kind === 'TURN_REQUEST' ? tr('Added to schedule', 'सूची में जोड़ दिया गया') : tr('Approved', 'मंज़ूर'),
    DECLINED: request.kind === 'TURN_REQUEST' ? tr('Not added today', 'आज सूची में जगह नहीं मिली') : tr('Declined', 'नामंज़ूर'),
    WITHDRAWN: tr('Withdrawn', 'वापस लिया गया'),
  };
  return <section className="panel request-card" aria-live="polite">
    <h2>{states[request.status]}</h2>
    <p>{tr('Request', 'अनुरोध')} {request.requestRef} · <time dateTime={request.updatedAt ?? request.submittedAtIst}>{new Date(request.updatedAt ?? request.submittedAtIst).toLocaleString(hindi ? 'hi-IN' : 'en-IN', { timeZone: 'Asia/Kolkata' })} IST</time></p>
    {request.movedTo && <p>{dateText(request.movedTo, hindi ? 'hi-IN' : 'en-IN')}</p>}
    {request.note && <p>{request.note}</p>}
    {request.status === 'PENDING' && withdraw && <button className="button secondary" onClick={withdraw}>{tr('Withdraw request', 'अनुरोध वापस लें')}</button>}
    {request.ticket && <a className="button primary" href={`${request.ticket}${hindi ? '?lang=hi' : ''}`}>{tr('Open my turn ticket', 'मेरी बारी की पर्ची खोलें')}</a>}
  </section>;
}

export function Receipt({ token }: { token: string }) {
  const [hindi, setHindi] = useState(preferHindi);
  const [item, setItem] = useState<RequestView>();
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const sync = useLiveSync(!expired, (since) => growerWorkflow.receipt(token, since), (result) => {
    setItem(result.request);
    setError(false);
  }, (failure) => {
    if (isExpired(failure)) { setExpired(true); return true; }
    setError(true);
    return false;
  });
  async function withdraw() {
    if (busy) return;
    setError(false);
    setBusy(true);
    try { setItem((await growerWorkflow.withdraw(token)).request); sync.refresh(); }
    catch { setError(true); }
    finally { setBusy(false); }
  }
  return <PublicSurface hindi={hindi} change={setHindi}>
    <h1>{hindi ? 'मेरे अनुरोध की स्थिति' : 'My request status'}</h1>
    {expired ? <p className="error-banner" role="alert">{expiredMessage(hindi)}</p> : <>
      <LiveStatus sync={sync} hindi={hindi} />
      {item && <RequestCard request={item} hindi={hindi} withdraw={busy ? undefined : () => void withdraw()} />}
      {error && <p className="error-banner" role="alert">{hindi ? 'स्थिति नहीं खुली। फिर से देखें।' : 'Could not check the request. Refresh to try again.'}</p>}
    </>}
  </PublicSurface>;
}
