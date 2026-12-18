import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, CircleAlert, CircleCheck, Droplets, MapPin, RefreshCw } from 'lucide-react';
import { ApiError, api } from './client';
import { clockText, type GrowerView } from './domain/model';

const translations = {
  en: {
    title: 'Your pump turn', location: 'Community pump 01, Bharatpur', loading: 'Loading your turn…',
    unavailable: 'This link is unavailable. Ask your pump operator for a new one.', retry: 'Try again', refresh: 'Refresh schedule',
    ready: 'Turn scheduled', done: 'Turn complete', wait: 'Backup needed',
    readyHelp: 'Be ready at the pump by the start of your turn. Refresh this page for changes.',
    doneHelp: 'Your pump operator marked this turn complete.',
    waitHelp: 'There is no available turn before your deadline. Contact your pump operator to discuss a backup.',
    deadline: 'Finish by', minutes: 'Pump time', crop: 'Crop', timeZone: 'India Standard Time', sample: 'FrostTurn pilot demonstration',
  },
  hi: {
    title: 'पंप पर आपकी बारी', location: 'सामुदायिक पंप 01, भरतपुर', loading: 'आपकी बारी की जानकारी आ रही है…',
    unavailable: 'यह लिंक उपलब्ध नहीं है। पंप संचालक से नया लिंक माँगें।', retry: 'फिर कोशिश करें', refresh: 'समय फिर से देखें',
    ready: 'बारी तय है', done: 'बारी पूरी हुई', wait: 'दूसरा इंतज़ाम ज़रूरी है',
    readyHelp: 'अपनी बारी शुरू होने से पहले पंप पर पहुँचें। समय में बदलाव देखने के लिए पेज फिर से खोलें।',
    doneHelp: 'पंप संचालक ने आपकी बारी पूरी होने की पुष्टि कर दी है।',
    waitHelp: 'तय समय से पहले पंप खाली नहीं है। दूसरे इंतज़ाम के लिए पंप संचालक से बात करें।',
    deadline: 'इस समय तक पूरा करें', minutes: 'पंप का समय', crop: 'फ़सल', timeZone: 'भारतीय मानक समय', sample: 'FrostTurn का परीक्षण संस्करण',
  },
};

const hindiCrops: Record<string, string> = { Mustard: 'सरसों', Chickpea: 'चना', Peas: 'मटर', 'Rabi onion': 'रबी प्याज़', Cabbage: 'पत्ता गोभी' };

export function Grower({ shareToken }: { shareToken: string }) {
  const [language, setLanguage] = useState<'en' | 'hi'>(() => navigator.language.startsWith('hi') ? 'hi' : 'en');
  const [view, setView] = useState<GrowerView | null>(null);
  const [error, setError] = useState(false);
  const [isLoading, setLoading] = useState(true);
  const t = translations[language];

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(false);
    try { setView(await api.grower(shareToken)); } catch (failure) {
      if (failure instanceof ApiError && [401, 404].includes(failure.status)) setView(null);
      setError(true);
    } finally { setLoading(false); }
  }, [shareToken]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { document.documentElement.lang = language; }, [language]);

  const Icon = view?.completed ? CircleCheck : view?.booking ? CalendarClock : CircleAlert;

  return <main className="grower" lang={language}>
    <header className="grower-top"><a className="brand" href="/" aria-label="FrostTurn"><span className="brand-mark"><Droplets size={19} /></span>FrostTurn</a><div className="language" aria-label="Language"><button type="button" aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>English</button><button type="button" lang="hi" aria-pressed={language === 'hi'} onClick={() => setLanguage('hi')}>हिन्दी</button></div></header>
    <div className="grower-content">
      <h1>{t.title}</h1>
      <p className="grower-location"><MapPin size={17} />{t.location}</p>
      {isLoading && !view && <p role="status">{t.loading}</p>}
      {error && <p role="alert" className="error-banner">{t.unavailable}</p>}
      {view && <section className={`grower-ticket ${view.booking ? '' : 'grower-ticket-wait'}`} aria-live="polite">
        <div className="grower-status"><Icon size={21} />{view.completed ? t.done : view.booking ? t.ready : t.wait}</div>
        <h2>{view.plot.name}</h2>
        {view.booking && <p className="grower-time"><bdi>{clockText(view.booking.start)}–{clockText(view.booking.end)}</bdi><small>{t.timeZone}</small></p>}
        <p>{view.completed ? t.doneHelp : view.booking ? t.readyHelp : t.waitHelp}</p>
        <dl><div><dt>{t.crop}</dt><dd>{language === 'hi' ? hindiCrops[view.plot.crop] ?? view.plot.crop : view.plot.crop}</dd></div><div><dt>{t.deadline}</dt><dd>{clockText(view.plot.deadline)}</dd></div><div><dt>{t.minutes}</dt><dd>{view.plot.minutes} {language === 'hi' ? 'मिनट' : 'min'}</dd></div></dl>
      </section>}
      <button className="button secondary" disabled={isLoading} onClick={() => void refresh()}><RefreshCw size={17} />{error ? t.retry : t.refresh}</button>
      <p className="grower-note">{t.sample}</p>
    </div>
  </main>;
}
