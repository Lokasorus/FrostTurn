import { useState } from 'react';
import { ArrowRight, Droplets, ZapOff } from 'lucide-react';
import { PanelDialog } from './Dialogs';
import { Timeline, type Strategy } from './Timeline';
import { applyCommand, samplePlan, viewPlan } from './domain/plan';
import { clockText, DEFAULT_SETTINGS, type Plot, type PlanView } from './domain/model';
import { Grower } from './Grower';

const initial = samplePlan();
const baseline = viewPlan(initial);
const withOutage = viewPlan(applyCommand(initial, { type: 'outage', outage: { start: 1035, end: 1110, reason: 'Power cut' } }, 'sample-outage', '2026-12-18T11:45:00.000Z'));

export function SampleGrower() {
  const plot = withOutage.plots.find(({ id }) => id === withOutage.optimized.waiting[0]) ?? withOutage.plots[0];
  const booking = withOutage.optimized.bookings.find(({ plotId }) => plotId === plot.id) ?? null;
  return <Grower preview={{ plot, booking, date: withOutage.date, pump: DEFAULT_SETTINGS.pump,
    location: DEFAULT_SETTINGS.location, completed: false, updatedAt: withOutage.activity[0]?.at ?? null,
    reason: withOutage.reasons?.[plot.id], outages: withOutage.outages,
  }} />;
}

export function CompareSample({ plan = withOutage }: { plan?: PlanView }) {
  const [hindi, setHindi] = useState(false);
  const total = plan.plots.length;
  const label = (english: string, hindiText: string) => hindi ? hindiText : english;
  return <section className="sample-comparison" aria-label="Sample schedule comparison" lang={hindi ? 'hi' : 'en'}>
    <header><span><ZapOff size={17} />{plan.outages.length ? label('Sample power cut', 'बिजली कटौती का उदाहरण') : label('Pump available', 'पंप उपलब्ध है')}</span><div className="language" aria-label="Preview language"><button aria-pressed={!hindi} onClick={() => setHindi(false)}>English</button><button lang="hi" aria-pressed={hindi} onClick={() => setHindi(true)}>हिन्दी</button></div></header>
    <p>{label('Plots with a turn before their deadline', 'तय समय से पहले बारी पाने वाले खेत')}</p>
    <div className="comparison-row"><span>{label('Booking order', 'बुकिंग का क्रम')}</span><meter min={0} max={total} value={plan.baseline.bookings.length} aria-label={label('Booking order', 'बुकिंग का क्रम')} /><strong>{plan.baseline.bookings.length}/{total}</strong></div>
    <div className="comparison-row"><span>{label('FrostTurn', 'FrostTurn')}</span><meter min={0} max={total} value={plan.optimized.bookings.length} aria-label="FrostTurn" /><strong>{plan.optimized.bookings.length}/{total}</strong></div>
  </section>;
}

export function Sample() {
  const [outage, setOutage] = useState(true);
  const [strategy, setStrategy] = useState<Strategy>('optimized');
  const [plot, setPlot] = useState<Plot | null>(null);
  const plan = outage ? withOutage : baseline;
  const slot = plot && plan[strategy].bookings.find((entry) => entry.plotId === plot.id);
  return <main className="sample-page">
    <p className="sample-ribbon">SAMPLE PREVIEW — READ ONLY / NOT SAVED</p>
    <header className="sample-header">
      <a className="brand" href="/"><span className="brand-mark"><Droplets size={21} /></span>FrostTurn</a>
      <a className="button secondary" href="/">Operator sign in <ArrowRight size={17} /></a>
    </header>
    <h1>One pump, twelve plots</h1>
    <p>Explore a fictional winter irrigation schedule in Bharatpur.</p>
    <button className="button secondary sample-toggle" aria-pressed={outage} onClick={() => setOutage(!outage)}><ZapOff size={17} />{outage ? 'Outage on · 17:15–18:30 IST' : 'Outage off'}</button>
    <CompareSample plan={plan} />
    <Timeline key={plan.version} plan={plan} strategy={strategy} setStrategy={setStrategy} select={setPlot} />
    {plot && <PanelDialog title={plot.name} close={() => setPlot(null)}>
      <p>{plot.crop} · {plot.minutes} min · Finish by {clockText(plot.deadline)} IST</p>
      <strong>{slot ? `${clockText(slot.start)}–${clockText(slot.end)} IST` : 'Needs backup'}</strong>
    </PanelDialog>}
  </main>;
}
