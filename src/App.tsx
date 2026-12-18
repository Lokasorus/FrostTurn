import { useCallback, useEffect, useState } from 'react';
import { Activity, ArrowDownUp, CalendarDays, CalendarRange, Check, CircleAlert, Clock3, Droplets, ListChecks, MapPin, Plus, RotateCcw, Search, Sprout, ZapOff } from 'lucide-react';
import { ApiError, api } from './client';
import { OutageForm, PanelDialog, PlotDetails, RequestForm } from './Dialogs';
import { StatusRail, Timeline, type Strategy } from './Timeline';
import { REQUEST_LIMIT, clockText, type Command, type PlanView, type Plot } from './domain/model';

const sessionKey = 'frostturn-operator';
type Section = 'plan' | 'requests' | 'activity';
type Dialog = { type: 'outage' | 'request' | 'reset' } | { type: 'plot'; id: string };
const sections = [
  { id: 'plan', label: 'Pump plan', icon: CalendarRange },
  { id: 'requests', label: 'Plot requests', icon: ListChecks },
  { id: 'activity', label: 'Activity log', icon: Activity },
] as const;

function RequestList({ plan, select }: { plan: PlanView; select: (plot: Plot) => void }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const waiting = new Set(plan.optimized.waiting);
  const completed = new Set(plan.completed.map((entry) => entry.plotId));
  const visible = plan.plots.filter((plot) => `${plot.name} ${plot.crop}`.toLowerCase().includes(search.trim().toLowerCase()) && (filter === 'all' || (filter === 'waiting' ? waiting.has(plot.id) : completed.has(plot.id))));
  return <section className="panel request-list"><header className="panel-heading"><div><h2>Plot requests</h2><p>{visible.length} of {plan.plots.length} requests</p></div><ArrowDownUp size={20} /></header>
    <div className="search-toolbar"><label><Search size={17} /><input aria-label="Search plots or crops" placeholder="Search plots or crops" value={search} onChange={(event) => setSearch(event.target.value)} /></label><select aria-label="Filter by status" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All statuses</option><option value="waiting">Needs backup</option><option value="complete">Complete</option></select></div>
    <div className="requests-grid">{visible.map((plot) => <button key={plot.id} onClick={() => select(plot)}><Sprout size={18} /><span><strong>{plot.name}</strong><small>{plot.crop}, {plot.minutes} min</small></span><span className="request-deadline">By {clockText(plot.deadline)}</span><span className={waiting.has(plot.id) ? 'waiting-label' : 'request-state'}>{waiting.has(plot.id) ? 'Needs backup' : completed.has(plot.id) ? 'Complete' : 'Scheduled'}</span></button>)}</div>
    {!visible.length && <p className="empty-table">No matching plots. Try a different search or status.</p>}
  </section>;
}

function ActivityLog({ plan }: { plan: PlanView }) {
  return <section className="panel activity-panel"><header className="panel-heading"><div><h2>Activity log</h2><p>Recent changes to this pump plan</p></div><Activity size={22} /></header>
    {plan.activity.length ? <ol className="event-list">{plan.activity.map((event) => <li key={event.version}><span className="event-icon"><Check size={17} /></span><div><strong>{event.message}</strong><time dateTime={event.at}>{new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(event.at))} IST</time></div><small>v{event.version}</small></li>)}</ol> : <p className="empty-table">No changes yet. Changes will appear here as you update the plan.</p>}
  </section>;
}

export function App() {
  const [section, setSection] = useState<Section>('plan');
  const [strategy, setStrategy] = useState<Strategy>('optimized');
  const [plan, setPlan] = useState<PlanView | null>(null);
  const [token, setToken] = useState('');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      let savedToken = sessionStorage.getItem(sessionKey);
      if (savedToken) {
        try {
          setPlan((await api.plan(savedToken)).plan);
          setToken(savedToken);
        } catch (failure) {
          if (!(failure instanceof ApiError) || failure.status !== 404) throw failure;
          sessionStorage.removeItem(sessionKey);
          savedToken = null;
        }
      }
      if (!savedToken) {
        const session = await api.create();
        sessionStorage.setItem(sessionKey, session.token);
        setPlan(session.plan);
        setToken(session.token);
      }
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not load your plan.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  function open(next: Dialog) { setError(''); setDialog(next); }
  function close() { if (!busy) { setDialog(null); setError(''); } }
  function select(plot: Plot) { open({ type: 'plot', id: plot.id }); }

  async function update(command: Command) {
    if (!plan || busy) return;
    setBusy(true);
    setError('');
    try {
      const { plan: updated } = await api.update(token, plan.version, command);
      setPlan(updated);
      setNotice(updated.activity[0]?.message ?? 'Plan updated');
      if (command.type === 'outage' || command.type === 'reset') { setSection('plan'); setStrategy('optimized'); }
      setDialog(null);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409) {
        try { setPlan((await api.plan(token)).plan); } catch { setError('The plan changed. Reload the page before you try again.'); return; }
      }
      setError(failure instanceof Error ? failure.message : 'Could not update the plan.');
    } finally { setBusy(false); }
  }

  async function createShare(plotId: string) {
    setError('');
    try {
      const share = await api.share(token, plotId);
      return `${location.origin}${location.pathname}#grower=${share.token}`;
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not create the grower link.'); return null; }
  }

  const selected = dialog?.type === 'plot' ? plan?.plots.find((plot) => plot.id === dialog.id) : null;
  const title = dialog?.type === 'outage' ? 'Report a pump outage' : dialog?.type === 'request' ? 'Add a plot request' : dialog?.type === 'reset' ? 'Reset the sample plan?' : selected?.name ?? 'Plot unavailable';

  return <div className="app-shell">
    <a className="skip-link" href="#main">Skip to pump workspace</a>
    <aside className="sidebar">
      <a className="brand" href="/" aria-label="FrostTurn home"><span className="brand-mark"><Droplets size={21} /></span><span>FrostTurn<small>Pump scheduling</small></span></a>
      <nav aria-label="Workspace sections">{sections.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-current={section === id ? 'page' : undefined} onClick={() => setSection(id)}><Icon size={19} /><span>{label}</span></button>)}</nav>
      <div className="sidebar-footer"><div className="pump-mark"><Sprout size={20} /></div><span><strong>Community pump 01</strong><small>Bharatpur, Rajasthan</small></span></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><span className="location"><MapPin size={17} />Bharatpur, Rajasthan</span><span className="demo-marker"><i />Demo workspace</span></header>
      <main id="main" className="content" tabIndex={-1}>
        <div className="page-heading"><div><h1>{section === 'plan' ? 'Evening pump plan' : section === 'requests' ? 'Plot requests' : 'Activity log'}</h1><p>Friday, 18 December 2026 <span aria-hidden="true">·</span> Bharatpur pilot scenario</p></div><div className="page-actions"><button className="button secondary" disabled={!plan || plan.plots.length >= REQUEST_LIMIT || busy} onClick={() => open({ type: 'request' })}><Plus size={19} />Add request</button><button className="button primary" disabled={!plan || busy} onClick={() => open({ type: 'outage' })}><ZapOff size={18} />Report outage</button></div></div>
        <div className="sr-only" role="status" aria-live="polite">{notice}</div>
        {loading && <div className="panel load-state" role="status"><span className="spinner" />Loading your pump plan…</div>}
        {error && !dialog && <div className="error-banner" role="alert"><CircleAlert size={20} /><span>{error}</span><button className="button secondary" onClick={() => void load()}>Try again</button></div>}
        {plan && section === 'plan' && <>
          <section className="field-hero" aria-label="Cold-night scenario">
            <div className="field-content"><h2>One pump before the frost.</h2><p>Give every plot a fair shot at its irrigation deadline.</p><span><Clock3 size={16} /> 16:00–22:00 IST</span></div>
          </section>
          <section className="metrics" aria-label="Evening plan overview">
            <div className="metric"><span className="metric-icon"><Sprout size={21} /></span><div><span>Plot requests</span><strong>{plan.plots.length}</strong></div></div>
            <div className="metric"><span className="metric-icon metric-yes"><CalendarDays size={20} /></span><div><span>Smart plan turns</span><strong>{plan.optimized.bookings.length}<small> / {plan.plots.length}</small></strong></div></div>
            {plan.optimized.waiting.length > 0 ? <button className="metric metric-button" onClick={() => document.getElementById('needs-attention')?.focus()}><span className="metric-icon metric-warn"><CircleAlert size={20} /></span><div><span>Need backup</span><strong>{plan.optimized.waiting.length}</strong></div></button> : <div className="metric"><span className="metric-icon"><CircleAlert size={20} /></span><div><span>Need backup</span><strong>0</strong></div></div>}
            {plan.outages.length > 0 ? <button className="metric metric-button last-metric" onClick={() => open({ type: 'outage' })}><span className="metric-icon metric-warn"><ZapOff size={20} /></span><div><span>Power outages</span><strong>{plan.outages.length}</strong></div></button> : <div className="metric last-metric"><span className="metric-icon"><ZapOff size={20} /></span><div><span>Power outages</span><strong>0</strong></div></div>}
          </section>
          <div className="plan-grid"><Timeline key={plan.version} plan={plan} strategy={strategy} setStrategy={setStrategy} select={select} /><StatusRail plan={plan} select={select} /></div>
        </>}
        {plan && section === 'requests' && <RequestList plan={plan} select={select} />}
        {plan && section === 'activity' && <ActivityLog plan={plan} />}
        {plan && <footer className="workspace-footer"><span>Sample plot data for the Bharatpur pilot</span><button className="button text-button" onClick={() => open({ type: 'reset' })}><RotateCcw size={16} />Reset sample plan</button></footer>}
      </main>
    </div>
    {dialog && plan && <PanelDialog title={title} close={close}>
      {error && <p className="error-banner" role="alert">{error}</p>}
      {dialog.type === 'outage' && <OutageForm plan={plan} busy={busy} submit={(command) => void update(command)} />}
      {dialog.type === 'request' && <RequestForm busy={busy} submit={(command) => void update(command)} />}
      {dialog.type === 'plot' && (selected ? <PlotDetails key={selected.id} plan={plan} plot={selected} busy={busy} submit={(command) => void update(command)} share={() => createShare(selected.id)} /> : <p>This plot was removed from the plan.</p>)}
      {dialog.type === 'reset' && <div className="dialog-form"><p>Restore the original plot requests and clear this plan’s outages and completed turns.</p><button className="button primary" disabled={busy} onClick={() => void update({ type: 'reset' })}><RotateCcw size={16} />{busy ? 'Restoring…' : 'Reset sample plan'}</button></div>}
    </PanelDialog>}
  </div>;
}
