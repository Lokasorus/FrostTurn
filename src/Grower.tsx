import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarClock, CircleAlert, CircleCheck, Download, Droplets, MapPin, Phone, RefreshCw, ZapOff } from 'lucide-react';
import { ApiError, api, growerWorkflow, type LiveTicket } from './client';
import { calendarEvent, download } from './downloads';
import { GrowerAudio } from './GrowerAudio';
import { OfflineStatus } from './OfflineStatus';
import { growerReason, whatsApp, type Language } from './domain/grower-text';
import { clockText, dateText, SAMPLE_DATE, type GrowerView } from './domain/model';
import { TicketActions } from './TicketActions';
import { useLiveSync } from './hooks/useLiveSync';
import { LiveStatus } from './LiveStatus';

const translations = {
  en: {
    title: 'Your pump turn', location: 'Community pump 01, Bharatpur', loading: 'Loading your turn…',
    unavailable: 'This link has expired or been replaced. Ask your pump operator for today’s link.', retry: 'Try again', refresh: 'Refresh schedule',
    ready: 'Confirmed', done: 'Completed', wait: 'No turn before deadline', shifted: 'Shifted',
    readyHelp: 'Be ready at the pump by the start of your turn. Refresh for changes.',
    doneHelp: 'Your pump operator marked this turn complete.',
    waitHelp: 'This plot currently has no turn before its deadline. Refresh for changes.',
    outage: 'Recorded pump outage', outageEnd: 'Estimated restoration', restored: 'Power restored',
    deadline: 'Finish by', minutes: 'Pump time', crop: 'Crop', timeZone: 'India Standard Time', sample: 'FrostTurn pilot demonstration',
    saved: 'Offline / saved copy', synced: 'Last synced', changed: 'Your schedule changed since your last visit.',
    call: 'Call operator', reminder: 'Download calendar reminder', contact: 'Contact your operator',
    keep: 'Keep my rescheduled turn', defer: 'Request deferral to tomorrow', swap: 'Ask to discuss a swap',
    required: 'Needed', available: 'Available', minute: 'min',
    preview: 'Sample grower ticket', previewHelp: 'For your own turn, open the private link or scan the QR code from your pump operator.',
    urgent: 'Urgent? You can also call or message your operator directly.', message: 'Message operator', deferred: 'Moved to tomorrow',
  },
  hi: {
    title: 'पंप पर आपकी बारी', location: 'सामुदायिक पंप 01, भरतपुर', loading: 'आपकी बारी की जानकारी आ रही है…',
    unavailable: 'यह लिंक समाप्त हो गया है या बदल दिया गया है। आज का नया लिंक अपने पंप संचालक से माँगें।', retry: 'फिर कोशिश करें', refresh: 'समय फिर से देखें',
    ready: 'पक्की', done: 'पूर्ण', wait: 'तय समय से पहले बारी नहीं मिली', shifted: 'बदली गई',
    readyHelp: 'अपनी बारी शुरू होने से पहले पंप पर पहुँचें। बदलाव देखने के लिए समय फिर से देखें।',
    doneHelp: 'पंप संचालक ने आपकी बारी पूरी होने की पुष्टि कर दी है।',
    waitHelp: 'आपके खेत के लिए तय समय से पहले पंप की बारी नहीं मिली है। बदलाव देखने के लिए समय फिर से देखें।',
    outage: 'पंप बंद रहने का समय', outageEnd: 'पंप चालू होने का अनुमान', restored: 'पंप फिर चालू है',
    deadline: 'इस समय तक पूरा करें', minutes: 'पंप का समय', crop: 'फ़सल', timeZone: 'भारतीय मानक समय', sample: 'FrostTurn का परीक्षण संस्करण',
    saved: 'ऑफ़लाइन / सहेजी हुई जानकारी', synced: 'आखिरी अपडेट', changed: 'आपके पिछली बार देखने के बाद बारी बदली है।',
    call: 'संचालक को फ़ोन करें', reminder: 'कैलेंडर रिमाइंडर डाउनलोड करें', contact: 'संचालक से संपर्क करें',
    keep: 'मैं बदली हुई बारी रखूँगा', defer: 'बारी कल करने का अनुरोध', swap: 'बारी बदलने पर बात करें',
    required: 'ज़रूरत', available: 'उपलब्ध', minute: 'मिनट',
    preview: 'किसान की पर्ची का उदाहरण', previewHelp: 'अपनी बारी देखने के लिए पंप संचालक का भेजा लिंक खोलें या क्यूआर कोड स्कैन करें।',
    urgent: 'जल्दी है? संचालक को फ़ोन या संदेश भी भेज सकते हैं।', message: 'संचालक को संदेश भेजें', deferred: 'बारी कल कर दी गई है',
  },
};

const hindiCrops: Record<string, string> = { Mustard: 'सरसों', Chickpea: 'चना', Peas: 'मटर', 'Rabi onion': 'रबी प्याज़', Cabbage: 'पत्ता गोभी' };
const requestedLanguage = () => new URLSearchParams(location.search).get('lang');

export function Grower({ shareToken, preview }: { shareToken: string; preview?: never } | { shareToken?: never; preview: GrowerView }) {
  const [language, setLanguage] = useState<Language>(() => {
    const requested = requestedLanguage();
    return requested === 'hi' || requested === 'en' ? requested : navigator.language.startsWith('hi') ? 'hi' : 'en';
  });
  const [view, setView] = useState<GrowerView | null>(preview ?? null);
  const latest = useRef<{ view: GrowerView; checkedAt: string } | null>(null);
  const refreshing = useRef(false);
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState(false);
  const [changed, setChanged] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState(false);
  const [isLoading, setLoading] = useState(Boolean(shareToken));
  const [live, setLive] = useState<LiveTicket>();
  const [invalid, setInvalid] = useState(false);
  const t = translations[language];

  const refresh = useCallback(async () => {
    if (!shareToken || refreshing.current) return;
    refreshing.current = true;
    setLoading(true);
    setError(false);
    try {
      const ticket = await api.grower(shareToken);
      latest.current = { view: ticket, checkedAt: ticket.cachedAt ?? new Date().toISOString() };
      setView(ticket);
      setSaved(Boolean(ticket.cachedAt));
      if (!ticket.cachedAt && 'subtle' in crypto) {
        try {
          const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(shareToken));
          const visitKey = 'frostturn-ticket-' + [...new Uint8Array(digest)].slice(0, 12).map((byte) => byte.toString(16).padStart(2, '0')).join('');
          const information = JSON.stringify([ticket.booking, ticket.completed, ticket.outages]);
          const previous = localStorage.getItem(visitKey);
          if (previous && information !== previous) setChanged(true);
          localStorage.setItem(visitKey, information);
          const keys = Object.keys(localStorage).filter((key) => key.startsWith('frostturn-ticket-'));
          for (const old of keys.slice(0, Math.max(0, keys.length - 24))) if (old !== visitKey) localStorage.removeItem(old);
        } catch { /* Visit history is optional when storage is blocked. */ }
      }
    } catch (failure) {
      if ((failure instanceof ApiError && [401, 404].includes(failure.status)) || (latest.current?.view.linkExpiresAt ?? Infinity) <= Date.now() / 1000) {
        latest.current = null;
        setView(null);
        setLive(undefined);
        setInvalid(true);
      } else if (latest.current) setSaved(true);
      setError(true);
    } finally { refreshing.current = false; setLoading(false); }
  }, [shareToken]);

  const sync = useLiveSync(Boolean(shareToken && !invalid), (since) => growerWorkflow.ticket(shareToken!, since), (result) => {
    if (result.ticket) {
      const changed = latest.current?.view.updatedAt !== result.ticket.updatedAt;
      // Keep the offline writer on the read-only ticket endpoint.
      if (changed) void refresh();
      setLive(result.ticket);
      setView(result.ticket);
      setSaved(false);
    }
  }, (failure) => {
    if (failure instanceof ApiError && failure.status === 404) {
      setInvalid(true);
      setLive(undefined);
      void refresh();
      return true;
    }
    return false;
  });

  useEffect(() => {
    if (!shareToken) return;
    const reconnect = () => void refresh();
    reconnect();
    window.addEventListener('online', reconnect);
    return () => window.removeEventListener('online', reconnect);
  }, [refresh, shareToken]);
  useEffect(() => {
    if (!selectedLanguage && !requestedLanguage() && view?.preferredLanguage) setLanguage(view.preferredLanguage);
  }, [selectedLanguage, view?.preferredLanguage]);
  useEffect(() => {
    const previous = document.documentElement.lang;
    document.documentElement.lang = language;
    return () => { document.documentElement.lang = previous; };
  }, [language]);

  const Icon = view?.completed ? CircleCheck : view?.booking ? CalendarClock : CircleAlert;
  const state = view?.deferredTo ? t.deferred : view?.completed ? t.done : view?.booking ? view.change === 'SHIFTED' ? t.shifted : t.ready : t.wait;
  const phone = view?.operatorPhone && /^\+[1-9]\d{7,14}$/.test(view.operatorPhone) ? view.operatorPhone : undefined;
  const localizedTime = (value: string) => new Intl.DateTimeFormat(language === 'hi' ? 'hi-IN' : 'en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(value));
  const chooseLanguage = (choice: Language) => { setLanguage(choice); setSelectedLanguage(true); };
  const checkedAt = latest.current?.checkedAt;

  return <main className="grower" lang={language}>
    <header className="grower-top"><a className="brand" href="/" aria-label="FrostTurn"><span className="brand-mark"><Droplets size={19} /></span>FrostTurn</a>
      <div className="language" aria-label="Language"><button aria-pressed={language === 'en'} onClick={() => chooseLanguage('en')}>English</button><button lang="hi" aria-pressed={language === 'hi'} onClick={() => chooseLanguage('hi')}>हिन्दी</button></div>
    </header>
    <div className="grower-content">
      <h1>{preview ? t.preview : t.title}</h1>
      {preview && <p className="operator-onboarding-help">{t.previewHelp}</p>}
      {view && <p className="grower-location"><MapPin size={17} />{view.location ? `${view.pump}, ${view.location}` : t.location}</p>}
      {isLoading && !view && <p role="status">{t.loading}</p>}
      {isLoading && view && <p role="status">{t.loading}</p>}
      {error && !view && <p role="alert" className="error-banner">{t.unavailable}</p>}
      {shareToken && <OfflineStatus language={language} />}
      {shareToken && !invalid && <LiveStatus sync={sync} hindi={language === 'hi'} />}
      {view && <section className={`grower-ticket ${view.booking ? '' : 'grower-ticket-wait'}`} aria-live="polite">
        <div className="grower-status"><Icon size={21} />{state}</div>
        <h2>{view.plot.name}</h2>
        <p className="grower-date">{dateText(view.date ?? SAMPLE_DATE, language === 'hi' ? 'hi-IN' : 'en-IN')}</p>
        {view.booking && <p className="grower-time"><bdi>{clockText(view.booking.start)}–{clockText(view.booking.end)}</bdi><small>{t.timeZone}</small></p>}
        {changed && <p className="ticket-notice" role="status">{t.changed}</p>}
        <p>{view.deferredTo ? dateText(view.deferredTo, language === 'hi' ? 'hi-IN' : 'en-IN') : view.completed ? t.doneHelp : view.booking ? t.readyHelp : t.waitHelp}</p>
        {!view.booking && !view.deferredTo && view.reason && <p className="ticket-reason"><strong>{growerReason(view.reason.code, language)}</strong><br />{t.required} {view.reason.requiredMinutes} · {t.available} {view.reason.availableMinutes} {t.minute}</p>}
        {view.outages.length > 0 && <section className="grower-outages" aria-labelledby="grower-outage-title">
          <h3 id="grower-outage-title"><ZapOff size={17} />{t.outage}</h3>
          <ul>{(view.outageDetails ?? view.outages.map((entry) => ({ ...entry, resolved: false, expectedRestore: entry.end }))).map(({ start, end, resolved, expectedRestore }, index) =>
            <li key={`${start}-${index}`}><bdi>{clockText(start)}–{clockText(end)}</bdi> <span>{t.timeZone}</span><p>{resolved ? t.restored : `${t.outageEnd} ${clockText(expectedRestore)}`}</p></li>)}</ul>
        </section>}
        <dl><div><dt>{t.crop}</dt><dd>{language === 'hi' ? hindiCrops[view.plot.crop] ?? view.plot.crop : view.plot.crop}</dd></div><div><dt>{t.deadline}</dt><dd>{clockText(view.plot.deadline)}</dd></div><div><dt>{t.minutes}</dt><dd>{view.plot.minutes} {t.minute}</dd></div></dl>
        {checkedAt && <p className="ticket-sync">{saved && <strong>{t.saved} · </strong>}{t.synced} <time dateTime={checkedAt}>{localizedTime(checkedAt)} IST</time></p>}
      </section>}
      {shareToken && live && !invalid && <TicketActions key={`${shareToken}-${live.booking?.start}-${live.booking?.end}`} token={shareToken} view={live} hindi={language === 'hi'} offline={saved || sync.status === 'offline'} changed={sync.refresh} />}
      {shareToken && <div className="grower-actions">
        {view && <GrowerAudio key={`${language}-${view.updatedAt}`} token={shareToken} view={view} language={language} />}
        {view?.booking && !view.completed && <button className="button secondary" onClick={() => { const contents = calendarEvent(view, language); if (contents) download(`frostturn-${view.date}.ics`, contents, 'text/calendar;charset=utf-8'); }}><Download size={17} />{t.reminder}</button>}
        <button className="button secondary" disabled={isLoading} onClick={() => void refresh()}><RefreshCw size={17} />{error ? t.retry : t.refresh}</button>
      </div>}
      {view && phone && <section className="grower-contact" aria-label={t.contact}>
        <p>{t.urgent}</p>
        <a className="button secondary" href={`tel:${phone}`}><Phone size={17} />{t.call}</a>
        <a className="button secondary" href={whatsApp(phone, `${view.plot.name} · ${view.date ?? ''}`)} target="_blank" rel="noreferrer">{t.message}</a>
      </section>}
      {view && !view.pump && <p className="grower-note">{t.sample}</p>}
    </div>
  </main>;
}
