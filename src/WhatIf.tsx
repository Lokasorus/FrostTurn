import { useMemo, useState } from 'react';
import { ZapOff } from 'lucide-react';
import { DEFAULT_SETTINGS, clockText, type Command, type PlanView } from './domain/model';
import { growerReason, type Language } from './domain/grower-text';
import { simulateOutage } from './domain/simulate';
import { DialogActions } from './Dialogs';

const labels = {
  en: { kept: 'Kept', shifted: 'Shifted', dropped: 'Dropped', recovered: 'Recovered' },
  hi: { kept: 'बरकरार', shifted: 'बदली गई', dropped: 'छूट गई', recovered: 'फिर मिली' },
};

export function WhatIf({ plan, busy, submit }: { plan: PlanView; busy: boolean; submit: (change: Command) => void }) {
  const window = plan.settings ?? DEFAULT_SETTINGS;
  const [start, setStart] = useState(window.start);
  const [end, setEnd] = useState(Math.min(window.start + 30, window.end));
  const [restoration, setRestoration] = useState(end);
  const [reason, setReason] = useState('Power cut');
  const [note, setNote] = useState('');
  const [language, setLanguage] = useState<Language>('en');
  const outage = { start, end: Math.max(end, restoration), reportedEnd: end, expectedRestore: restoration, reason, note };
  const result = useMemo(() => {
    try { return { comparison: simulateOutage(plan, outage) }; }
    catch (failure) { return { error: (failure as Error).message }; }
  }, [plan, start, end, restoration, reason, note]);
  const choices = Array.from({ length: (window.end - window.start) / 15 + 1 }, (_, index) => window.start + index * 15);
  const field = (label: string, value: number, change: (next: number) => void) => <label>{label}<select value={value} onChange={(event) => change(Number(event.target.value))}>
    {choices.map((time) => <option key={time} value={time}>{clockText(time)} IST</option>)}
  </select></label>;

  return <div className="what-if">
    <p>Preview how turns move. Grower links update when you apply and publish.</p>
    <div className="dialog-form">
      <div className="field-pair">{field('Outage starts', start, setStart)}{field('Reported outage ends', end, setEnd)}</div>
      {field('Estimated restoration', restoration, setRestoration)}
      <label>Reason<select value={reason} onChange={(event) => setReason(event.target.value)}><option>Power cut</option><option>Pump maintenance</option><option>Water supply interrupted</option></select></label>
      <label>Note (optional)<input value={note} maxLength={120} onChange={(event) => setNote(event.target.value)} /></label>
    </div>
    {result.error && <p className="error-banner" role="status">{result.error}</p>}
    {result.comparison && (() => {
      const { current, simulated, bookingOrderBaseline, ...diff } = result.comparison;
      const segment = (planView: PlanView) => planView.optimized.bookings.map((slot) => {
        const name = plan.plots.find(({ id }) => id === slot.plotId)?.name ?? '';
        return <span key={slot.plotId} style={{ left: `${(slot.start - window.start) / (window.end - window.start) * 100}%`, width: `${(slot.end - slot.start) / (window.end - window.start) * 100}%` }} title={`${name} ${clockText(slot.start)}–${clockText(slot.end)}`} />;
      });
      return <section className="scenario-result" aria-label="Outage preview result">
        <div className="what-if-counts" role="status"><span>Current <strong>{current.optimized.bookings.length}</strong></span><span>FrostTurn preview <strong>{simulated.optimized.bookings.length}</strong></span><span>Booking order <strong>{bookingOrderBaseline.bookings.length}</strong></span></div>
        <div className="preview-rails" aria-hidden="true"><div>{segment(current)}</div><div>{segment(simulated)}</div></div>
        <div className="language" aria-label="Explanation language"><button aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>English</button><button aria-pressed={language === 'hi'} lang="hi" onClick={() => setLanguage('hi')}>हिन्दी</button></div>
        <ul className="scenario-plots" lang={language}>
          {(['dropped', 'shifted', 'recovered', 'kept'] as const).flatMap((type) => diff[type].map((id) => {
            const plot = plan.plots.find((entry) => entry.id === id);
            const failure = simulated.reasons?.[id];
            return <li key={id}><span className={`scenario-status scenario-${type}`}>{labels[language][type]}</span><div><strong>{plot?.name}</strong>
              {failure && <p>{growerReason(failure.code, language)} {failure.availableMinutes}/{failure.requiredMinutes} {language === 'hi' ? 'मिनट' : 'min'}.</p>}</div></li>;
          }))}
        </ul>
      </section>;
    })()}
    <DialogActions><button className="button primary" disabled={busy || !result.comparison} onClick={() => submit({ type: 'publish-outage', outage })}>
      <ZapOff size={17} />{busy ? 'Publishing…' : 'Apply and publish outage'}
    </button></DialogActions>
  </div>;
}
