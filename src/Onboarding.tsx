import { useState, type FormEvent } from 'react';
import { Droplets, FileUp, Plus, Trash2 } from 'lucide-react';
import { SettingsForm } from './Dialogs';
import { clockText, type PlanSettings } from './domain/model';
import { parsePlotCsv } from './domain/plot-csv';
import { optionalPhone, plotInput, type OperatorWorkspace, type PlotInput } from './domain/validation';

type Profile = OperatorWorkspace['profile'];

export function ProfileFields({ profile }: { profile: Profile }) {
  return <>
    <label>Display name<input name="displayName" autoComplete="name" minLength={2} maxLength={60} defaultValue={profile.displayName} required /></label>
    <label>Pump shed name<input name="shed" minLength={2} maxLength={60} defaultValue={profile.shed} required /></label>
    <label>Village or block<input name="village" minLength={2} maxLength={60} defaultValue={profile.village} required /></label>
    <label>Callback phone (optional)<input name="phone" type="tel" autoComplete="tel" pattern="[+][1-9][0-9]{7,14}" defaultValue={profile.phone} placeholder="+91…" /></label>
    <label>Default grower language<select name="language" defaultValue={profile.language}><option value="en">English</option><option value="hi">हिन्दी</option></select></label>
  </>;
}

export function readProfile(form: HTMLFormElement): Profile {
  const fields = new FormData(form);
  const read = (key: string) => String(fields.get(key) ?? '').trim();
  return {
    displayName: read('displayName'), shed: read('shed'), village: read('village'), phone: optionalPhone.parse(read('phone')), language: read('language') === 'hi' ? 'hi' : 'en',
  };
}

export function Onboarding({ name, busy, error, save, signOut }: { name: string; busy: boolean; error: string; save: (workspace: OperatorWorkspace) => void; signOut: () => void }) {
  const [step, setStep] = useState(1);
  const [profile, setProfile] = useState<Profile>({ displayName: name, shed: '', village: '', phone: '', language: 'en' });
  const [pump, setPump] = useState<PlanSettings>();
  const [plots, setPlots] = useState<PlotInput[]>([]);
  const [issue, setIssue] = useState('');
  const [reading, setReading] = useState(false);

  function acceptPlots(entries: PlotInput[]) {
    if (!pump || entries.some((plot) => plot.deadline <= pump.start || plot.deadline > pump.end)) throw new Error('Every deadline must fall within the operating hours you just set.');
    if (entries.length > 14) throw new Error('Add at most 14 plots to the first schedule.');
    if (new Set(entries.map((plot) => plot.name.normalize('NFKC').toLowerCase())).size !== entries.length) throw new Error('Plot labels must be unique.');
    setPlots(entries);
    setIssue('');
  }

  function addPlot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const [hours, minutes] = String(data.get('deadline')).split(':').map(Number);
    const plot = plotInput.safeParse({ name: data.get('plot'), crop: data.get('crop'), minutes: Number(data.get('minutes')), deadline: hours * 60 + minutes });
    if (!plot.success) { setIssue('Use a valid plot, crop, pump duration, and deadline in 15-minute steps.'); return; }
    try { acceptPlots([...plots, plot.data]); form.reset(); }
    catch (failure) { setIssue((failure as Error).message); }
  }

  return <main className="onboarding">
    <header><span className="brand"><span className="brand-mark"><Droplets size={20} /></span>FrostTurn</span><button className="button secondary" disabled={busy} onClick={signOut}>Sign out</button></header>
    <section className="panel onboarding-panel" aria-labelledby="onboarding-title">
      <p className="step-label">Step {step} of 3</p>
      <h1 id="onboarding-title">{['Set up your pump shed', 'Add your first pump', 'Add your first plots'][step - 1]}</h1>
      {step === 1 && <p className="operator-onboarding-help">This setup is for pump operators. If you’re a grower, open the link or QR code your operator shared, or <a href="/sample?view=grower">view a sample grower ticket</a>.</p>}
      {(issue || error) && <p className="error-banner" role="alert">{issue || error}</p>}
      {step === 1 && <form className="dialog-form" onSubmit={(event) => { event.preventDefault(); try { setProfile(readProfile(event.currentTarget)); setStep(2); setIssue(''); } catch { setIssue('Check the phone number and try again.'); } }}>
        <ProfileFields profile={profile} /><button className="button primary">Continue</button>
      </form>}
      {step === 2 && <SettingsForm settings={pump} initialLocation={profile.village} action="Continue" busy={false} submit={(settings) => { setPump(settings); setIssue(''); setStep(3); }} />}
      {step === 3 && pump && <>
        <p>Use the grower’s deadline. You can also start with an empty schedule.</p>
        <form className="dialog-form" onSubmit={addPlot}>
          <div className="field-pair"><label>Plot label<input name="plot" minLength={2} maxLength={42} required /></label><label>Crop<input name="crop" minLength={2} maxLength={30} required /></label></div>
          <div className="field-pair"><label>Pump time (minutes)<input name="minutes" type="number" min={15} max={120} step={15} defaultValue={30} required /></label><label>Finish by (IST)<input name="deadline" type="time" step={900} required /></label></div>
          <button className="button secondary" disabled={busy || reading || plots.length >= 14}><Plus size={17} />Add plot</button>
        </form>
        <label className="csv-picker"><span><FileUp size={17} />Preview CSV import</span><input aria-label="Preview CSV import" type="file" accept=".csv,text/csv" disabled={busy || reading} onChange={async (event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          if (!file) return;
          setReading(true);
          try {
            if (file.size > 16_384) throw new Error('Choose a CSV smaller than 16 KB.');
            acceptPlots([...plots, ...parsePlotCsv(await file.text())]);
          } catch (failure) { setIssue((failure as Error).message); }
          finally { input.value = ''; setReading(false); }
        }} /></label>
        {!!plots.length && <ul className="starter-plots" aria-label="Plots to save">{plots.map((plot) => <li key={plot.name}><span><strong>{plot.name}</strong><small>{plot.crop} · {plot.minutes} min · by {clockText(plot.deadline)} IST</small></span><button className="icon-button" aria-label={`Remove ${plot.name}`} disabled={busy || reading} onClick={() => setPlots((entries) => entries.filter((entry) => entry.name !== plot.name))}><Trash2 size={17} /></button></li>)}</ul>}
        <div className="detail-actions">
          <button className="button primary" disabled={busy || reading} onClick={() => save({ profile, pump, plots })}>{busy ? 'Saving…' : plots.length ? 'Save workspace' : 'Skip to blank schedule'}</button>
        </div>
      </>}
      {step > 1 && <button className="button text-button onboarding-back" disabled={busy || reading} onClick={() => { setStep(step - 1); setIssue(''); }}>Back</button>}
    </section>
  </main>;
}
