import { useCallback, useEffect, useState } from 'react';
import { Activity, ArrowDownUp, BookOpen, CalendarDays, CalendarRange, Check, CircleAlert, Clock3, Droplets, Inbox as InboxIcon, ListChecks, LogOut, MapPin, Plus, Search, Settings2, Sprout, ZapOff } from 'lucide-react';
import { ApiError, operatorApi, type WorkspaceProfile } from './client';
import { OutageForm, PanelDialog, PlotDetails, RequestForm, SettingsForm } from './Dialogs';
import { AuditLog, Directory } from './FieldTools';
import { WhatIf } from './WhatIf';
import { RunSheet } from './RunSheet';
import { downloadPlan } from './downloads';
import { OfflineStatus } from './OfflineStatus';
import { Inbox, IntakeLink } from './Inbox';
import { LiveStatus } from './LiveStatus';
import { useLiveSync } from './hooks/useLiveSync';
import type { LinkAction, LinkInfo } from './ShareTools';
import { StatusRail, Timeline, type Strategy } from './Timeline';
import { REQUEST_LIMIT, clockText, dateText, todayInIndia, type Command, type PlanSettings, type PlanView, type Plot } from './domain/model';
import type { DirectoryPlot, Pump } from './domain/workspace';

export type Section = 'plan' | 'inbox' | 'requests' | 'directory' | 'activity';
type Dialog = { type: 'outage' | 'what-if' | 'request' | 'create' | 'settings' | 'picker' | 'audit' | 'close-plan' | 'print' | 'intake' } | { type: 'plot' | 'edit'; id: string };
const sections = [
  { id: 'plan', label: 'Pump plan', icon: CalendarRange },
  { id: 'inbox', label: 'Inbox', icon: InboxIcon },
  { id: 'requests', label: 'Plot requests', icon: ListChecks },
  { id: 'directory', label: 'Plot directory', icon: BookOpen },
  { id: 'activity', label: 'Activity log', icon: Activity },
] as const;

function RequestList({ plan, select, edit, links, linkError }: { plan: PlanView; select: (plot: Plot) => void; edit: (plot: Plot) => void; links: Record<string, LinkInfo['state']>; linkError: boolean }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const waiting = new Set(plan.optimized.waiting);
  const completed = new Set(plan.completed.map((entry) => entry.plotId));
  const visible = plan.plots.filter((plot) => `${plot.name} ${plot.crop}`.toLowerCase().includes(search.trim().toLowerCase()) && (filter === 'all' || (filter === 'waiting' ? waiting.has(plot.id) : completed.has(plot.id))));
  return <section className="panel request-list"><header className="panel-heading"><div><h2>Plot requests</h2><p>{visible.length} of {plan.plots.length} requests</p></div><ArrowDownUp size={20} /></header>
    <div className="search-toolbar"><label><Search size={17} /><input aria-label="Search plots or crops" placeholder="Search plots or crops" value={search} onChange={(event) => setSearch(event.target.value)} /></label><select aria-label="Filter by status" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All statuses</option><option value="waiting">Needs backup</option><option value="complete">Complete</option></select></div>
    <div className="requests-grid">{visible.map((plot) => <div key={plot.id} className="request-row">
      <span><strong>{plot.name}</strong><small>{plot.crop}, {plot.minutes} min · By {clockText(plot.deadline)} IST</small>
        <small>Grower link · {links[plot.id] ?? (linkError ? 'Status unavailable' : 'Checking…')}</small></span>
      <span className={waiting.has(plot.id) ? 'waiting-label' : 'request-state'}>{plot.deferredTo ? 'Deferred' : waiting.has(plot.id) ? 'Needs backup' : completed.has(plot.id) ? 'Complete' : 'Scheduled'}</span>
      <div className="request-actions">{!completed.has(plot.id) && plan.status !== 'COMPLETED' && <button className="button secondary" aria-label={`Edit ${plot.name}`} onClick={() => edit(plot)}>Edit</button>}
        <button className="button secondary" aria-label={`Link and QR for ${plot.name}`} onClick={() => select(plot)}>Link / QR</button>
      </div>
    </div>)}</div>
    {!visible.length && <p className="empty-table">No matching plots. Try a different search or status.</p>}
  </section>;
}

function ActivityLog({ plan }: { plan: PlanView }) {
  return <section className="panel activity-panel"><header className="panel-heading"><div><h2>Activity log</h2><p>Recent changes to this pump plan</p></div><Activity size={22} /></header>
    {plan.activity.length ? <ol className="event-list">{plan.activity.map((event) => <li key={event.version}><span className="event-icon"><Check size={17} /></span><div><strong>{event.message}</strong><time dateTime={event.at}>{new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(event.at))} IST</time></div><small>v{event.version}</small></li>)}</ol> : <p className="empty-table">No changes yet. Changes will appear here as you update the plan.</p>}
  </section>;
}

export function App({ token, profile, account, signOut, date, setDate, pump: selectedPump, pumps, changePump, managePumps, section, setSection }: {
  token: string; profile: WorkspaceProfile; account: () => void; signOut: () => void; date: string; setDate: (date: string) => void;
  section: Section; setSection: (section: Section) => void;
  pump: Pump; pumps: Pump[]; changePump: (id: string) => void; managePumps: () => void;
}) {
  const [strategy, setStrategy] = useState<Strategy>('optimized');
  const [plan, setPlan] = useState<PlanView | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [upcoming, setUpcoming] = useState<string[]>([]);
  const [datesError, setDatesError] = useState('');
  const [fairnessError, setFairnessError] = useState('');
  const [directory, setDirectory] = useState<DirectoryPlot>();
  const [copyPrevious, setCopyPrevious] = useState(false);
  const [conflict, setConflict] = useState<ApiError['details']>();
  const [runSheet, setRunSheet] = useState<Record<string, string> | null>(null);
  const [fairness, setFairness] = useState<Array<{ id: string; missedYesterday: boolean; missedLast7Days: number }>>([]);
  const [inboxRevision, setInboxRevision] = useState(0);
  const [inboxCount, setInboxCount] = useState(0);
  const [confirmations, setConfirmations] = useState<string[]>([]);
  const [linkStates, setLinkStates] = useState<Record<string, LinkInfo['state']>>({});
  const [linkError, setLinkError] = useState(false);
  const pumpId = selectedPump.id;
  const sync = useLiveSync(true, (since) => operatorApi(token, date, pumpId).sync(since), (value) => {
    setInboxCount(value.count ?? 0);
    setInboxRevision(value.revision);
    setConfirmations(value.confirmations ?? []);
    if (!dialog && !busy && value.plan) {
      const updated = value.plan;
      setPlan((current) => !current || updated.version >= current.version ? updated : current);
    }
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setPlan((await operatorApi(token, date, pumpId).plan()).plan);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not load your plan.'); }
    finally { setLoading(false); }
  }, [date, token, pumpId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (section !== 'requests' || loading || !plan) return;
    let active = true;
    void operatorApi(token, date, pumpId).linkStates().then(({ states }) => {
      if (active) { setLinkStates(states); setLinkError(false); }
    }).catch(() => { if (active) { setLinkStates({}); setLinkError(true); } });
    return () => { active = false; };
  }, [section, loading, plan, token, date, pumpId, inboxRevision]);
  useEffect(() => {
    let active = true;
    void operatorApi(token, date, pumpId).dates().then(({ dates }) => {
      if (active) { setUpcoming(dates); setDatesError(''); }
    }).catch((failure) => { if (active) setDatesError(`Upcoming schedules could not load. ${(failure as Error).message}`); });
    return () => { active = false; };
  }, [token, date, pumpId]);
  useEffect(() => {
    if (dialog?.type !== 'plot') return;
    let active = true;
    setFairnessError('');
    void operatorApi(token, date, pumpId).fairness().then(({ plots }) => { if (active) setFairness(plots); })
      .catch((failure) => { if (active) setFairnessError(`Recent missed turns could not load. ${(failure as Error).message}`); });
    return () => { active = false; };
  }, [dialog, token, date, pumpId, plan?.version]);

  function open(next: Dialog) { setError(''); setDialog(next); }
  function close() { if (!busy) { setDialog(null); setError(''); setConflict(undefined); } }
  function select(plot: Plot) { open({ type: 'plot', id: plot.id }); }

  async function update(command: Command) {
    if (!plan || busy || conflict) return;
    setBusy(true);
    setError('');
    try {
      const { plan: updated } = await operatorApi(token, date, pumpId).update(plan.version, command);
      setPlan(updated);
      setNotice(updated.activity[0]?.message ?? 'Plan updated');
      sync.refresh();
      if (['outage', 'publish-outage', 'edit-outage', 'resolve-outage'].includes(command.type)) { setSection('plan'); setStrategy('optimized'); }
      setDialog(null);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'VERSION_CONFLICT') setConflict(failure.details);
      setError(failure instanceof Error ? failure.message : 'Could not update the plan.');
    } finally { setBusy(false); }
  }

  async function reloadConflict(keepForm: boolean) {
    setBusy(true);
    try {
      setPlan((await operatorApi(token, date, pumpId).plan()).plan);
      setConflict(undefined);
      setError('');
      if (!keepForm) setDialog(null);
      else setNotice('Latest schedule loaded. Review the form before applying your change again.');
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  async function createShare(plotId: string, action: LinkAction) {
    const share = await operatorApi(token, date, pumpId).share(plotId, action);
    return share.token ? `${location.origin}/g/${share.token}` : null;
  }

  async function prepareRunSheet() {
    if (!plan) return;
    setBusy(true);
    setError('');
    const links: Record<string, string> = {};
    try {
      for (const plot of plan.plots) {
        const link = await createShare(plot.id, 'issue');
        if (link) links[plot.id] = link;
        if (plan.plots.length > 4) await new Promise((done) => window.setTimeout(done, 270));
      }
      setDialog(null);
      setRunSheet(links);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  async function createSchedule(settings: PlanSettings) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      setPlan((await operatorApi(token, date, pumpId).create(settings, false, copyPrevious)).plan);
      if (date >= todayInIndia()) setUpcoming((dates) => [...new Set([...dates, date])].sort().slice(0, 15));
      setNotice('Schedule opened');
      sync.refresh();
      setDialog(null);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not create the schedule.'); }
    finally { setBusy(false); }
  }

  const selected = dialog?.type === 'plot' || dialog?.type === 'edit' ? plan?.plots.find((plot) => plot.id === dialog.id) : null;
  const titles = { outage: 'Manage outages', 'what-if': 'Preview a pump outage', request: 'Add a plot request', edit: 'Edit plot request', create: copyPrevious ? 'Copy previous schedule' : 'Create a daily schedule', settings: 'Edit pump details', plot: selected?.name ?? 'Plot unavailable', picker: 'Choose a directory plot', audit: 'Workspace activity', 'close-plan': 'Close this schedule?', print: 'Print pump run sheet' };
  const pump = plan?.settings ?? selectedPump.settings;
  const closed = plan?.status === 'COMPLETED';
  const dirty = Boolean(plan && (plan.status === 'DRAFT' || (plan.publishedVersion && plan.version !== plan.publishedVersion)));
  const status = { DRAFT: 'Draft', PUBLISHED: 'Published', OUTAGE_ACTIVE: 'Outage active', COMPLETED: 'Completed' }[plan?.status ?? 'PUBLISHED'];
  const conflictBanner = conflict && <div className="error-banner conflict-banner" role="alert">
    <div><strong>Another view saved this schedule</strong><p>{conflict.updatedBy ?? 'Operator'} · Version {conflict.currentVersion}{conflict.updatedAt ? ` · ${new Date(conflict.updatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST` : ''}</p>
      {conflict.currentSummary && <p>{conflict.currentSummary.requests} plot requests · {conflict.currentSummary.onTime} on-time turns</p>}
    </div><div className="detail-actions"><button className="button secondary" disabled={busy} onClick={() => void reloadConflict(false)}>Reload latest</button>
      {dialog && <button className="button secondary" disabled={busy} onClick={() => void reloadConflict(true)}>Review and reapply</button>}</div>
  </div>;
  const heading = section === 'plan' ? 'Pump workspace' : section === 'inbox' ? 'Inbox' : section === 'directory' ? 'Grower and plot directory' : section === 'requests' ? 'Plot requests' : 'Activity log';

  return <div className="app-shell">
    <a className="skip-link" href="#main">Skip to pump workspace</a>
    <aside className="sidebar">
      <a className="brand" href="/" aria-label="FrostTurn home"><span className="brand-mark"><Droplets size={21} /></span><span>FrostTurn<small>Pump scheduling</small></span></a>
      <nav aria-label="Workspace sections">{sections.map(({ id, label, icon: Icon }) => <button key={id} type="button" title={label} aria-label={label} aria-current={section === id ? 'page' : undefined} onClick={() => setSection(id)}><Icon size={19} /><span>{label}</span>
        {id === 'inbox' && inboxCount > 0 && <b className="inbox-count" aria-hidden="true">{inboxCount}</b>}</button>)}</nav>
      <p className="sr-only" role="status">{inboxCount} pending inbox requests</p>
      <div className="sidebar-footer"><button className="icon-button" title="Account" aria-label="Account" onClick={account}><Settings2 size={18} /></button><span><strong>{profile.workspace.profile.shed}</strong><small>{profile.workspace.profile.village}</small></span></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><span className="location"><MapPin size={17} />{pump.location}</span><div className="workspace-controls">
        <button className="button secondary" onClick={account}><Settings2 size={16} />Account settings</button>
        <button className="button text-button" onClick={signOut}><LogOut size={16} />Sign out</button>
      </div></header>
      <main id="main" className="content" tabIndex={-1}>
        <div className="page-heading"><div><h1>{heading}</h1>{section !== 'directory' && <p>{dateText(date)}</p>}</div>{(section === 'plan' || section === 'requests') && plan && !closed && <div className="page-actions"><button className="button secondary" disabled={plan.plots.length >= REQUEST_LIMIT || busy} onClick={() => { setDirectory(undefined); open({ type: 'request' }); }}><Plus size={19} />Add request</button>{section === 'plan' && <button className="button primary" disabled={busy} onClick={() => open({ type: 'what-if' })}><ZapOff size={18} />Preview outage</button>}</div>}</div>
        <OfflineStatus />
        {section !== 'directory' && <div className={`panel date-toolbar ${section !== 'plan' ? 'date-toolbar-compact' : ''}`}>
          <label>Pump<select value={pumpId} disabled={busy} onChange={(event) => changePump(event.target.value)}>{pumps.map((entry) => <option key={entry.id} value={entry.id}>{entry.settings.pump}{entry.archived ? ' (archived)' : ''}</option>)}</select></label>
          <label><CalendarDays size={18} />Schedule date<input type="date" required value={date} disabled={busy} min="0001-01-01" max="9999-12-31" onChange={(event) => { if (event.target.validity.valid) setDate(event.target.value); }} /></label>
          {section === 'plan' && <><button className="button secondary" disabled={busy || !plan || closed} onClick={() => open({ type: 'settings' })}><Settings2 size={17} />Pump details</button>
            <button className="button secondary" disabled={busy} onClick={managePumps}>Manage pumps</button></>}
        </div>}
        {section === 'plan' && upcoming.length > 0 && <nav className="schedule-dates" aria-label="Upcoming schedules">
          <span>Upcoming schedules</span>{upcoming.map((day) => <button key={day} className="button secondary" type="button" aria-current={day === date ? 'date' : undefined} disabled={busy} onClick={() => setDate(day)}>{dateText(day)}</button>)}
        </nav>}
        {datesError && <p role="status" className="step-label">{datesError}</p>}
        <div className="sr-only" role="status" aria-live="polite">{notice}</div>
        {loading && <div className="panel schedule-skeleton" role="status"><strong>Loading your pump plan…</strong><div aria-hidden="true"><span /><span /><span /></div></div>}
        {!dialog && (conflictBanner || (error && <div className="error-banner" role="alert"><CircleAlert size={20} /><span>{error}</span><button className="button secondary" onClick={() => void load()}>Try again</button></div>))}
        {section === 'plan' && !loading && !error && !plan && <section className="panel no-schedule"><CalendarRange size={28} /><h2>No schedule for this date</h2>
          {selectedPump.archived ? <p>Restore this pump in Manage pumps to open a new schedule.</p> : <><p>Set the pump's operating hours, then add plot requests for this day.</p>
            <div className="detail-actions"><button className="button primary" onClick={() => { setCopyPrevious(false); open({ type: 'create' }); }}><Plus size={18} />Create schedule</button>
              <button className="button primary" onClick={() => { setCopyPrevious(true); open({ type: 'create' }); }}>Copy from previous date</button></div></>}
        </section>}
        {plan && section === 'plan' && <>
          <section className="field-hero" aria-label="Pump operating hours">
            <div className="field-content"><h2>{pump.pump}</h2><p>{pump.location}</p><span><Clock3 size={16} /> {clockText(pump.start)}–{clockText(pump.end)} IST</span></div>
          </section>
          <div className="publish-bar">
            <p className="status-pill"><strong>{status}</strong>{dirty && plan.publishedVersion ? ' · Unpublished changes' : ''}</p>
            {dirty && !closed && <button className="button primary" disabled={busy} onClick={() => void update({ type: 'publish' })}>Publish schedule</button>}
            {!dirty && !closed && plan.publishedVersion && !plan.outages.some((outage) => !outage.resolved) && <button className="button secondary" disabled={busy} onClick={() => open({ type: 'close-plan' })}>Close schedule</button>}
          </div>
          <section className="metrics" aria-label="Evening plan overview">
            <div className="metric"><span className="metric-icon"><Sprout size={21} /></span><div><span>Plot requests</span><strong>{plan.plots.length}</strong></div></div>
            <div className="metric"><span className="metric-icon metric-yes"><CalendarDays size={20} /></span><div><span>Smart plan turns</span><strong>{plan.optimized.bookings.length}<small> / {plan.plots.length}</small></strong></div></div>
            {plan.optimized.waiting.length > 0 ? <button className="metric metric-button" onClick={() => document.getElementById('needs-attention')?.focus()}><span className="metric-icon metric-warn"><CircleAlert size={20} /></span><div><span>Need backup</span><strong>{plan.optimized.waiting.length}</strong></div></button> : <div className="metric"><span className="metric-icon"><CircleAlert size={20} /></span><div><span>Need backup</span><strong>0</strong></div></div>}
            {plan.outages.length > 0 && !closed ? <button className="metric metric-button last-metric" onClick={() => open({ type: 'outage' })}><span className="metric-icon metric-warn"><ZapOff size={20} /></span><div><span>Power outages</span><strong>{plan.outages.length}</strong></div></button> : <div className="metric last-metric"><span className="metric-icon"><ZapOff size={20} /></span><div><span>Power outages</span><strong>{plan.outages.length}</strong></div></div>}
          </section>
          <div className="plan-grid"><Timeline key={plan.version} plan={plan} strategy={strategy} setStrategy={setStrategy} select={select} confirmations={confirmations} /><StatusRail plan={plan} select={select} /></div>
          <div className="schedule-exports detail-actions"><button className="button secondary" disabled={dirty || !plan.plots.length} onClick={() => open({ type: 'print' })}>Print run sheet</button>
            {dirty && <small>Publish the schedule to print the run sheet.</small>}
            <button className="button secondary" onClick={() => downloadPlan(plan, 'csv')}>Download CSV</button>
            <button className="button secondary" onClick={() => downloadPlan(plan, 'json')}>Download JSON</button>
          </div>
        </>}
        {plan && section === 'requests' && <RequestList plan={plan} select={select} edit={(plot) => open({ type: 'edit', id: plot.id })} links={linkStates} linkError={linkError} />}
        {section === 'requests' && plan?.plots.length === REQUEST_LIMIT && <p role="status">This pump can schedule up to {REQUEST_LIMIT} requests per day. The directory can hold additional plots.</p>}
        {(section === 'plan' || section === 'inbox') && <div className="inbox-controls">
          <LiveStatus sync={sync} />
          {!selectedPump.archived && <button className="button secondary" onClick={() => open({ type: 'intake' })}>Intake link</button>}
        </div>}
        {section === 'inbox' && <Inbox token={token} date={date} pump={pumpId} revision={inboxRevision} changed={() => { sync.refresh(); void load(); }} />}
        {section === 'directory' && <section className="panel directory-workspace"><Directory token={token} /></section>}
        {section === 'activity' && <>{plan && <ActivityLog plan={plan} />}<button className="button secondary" onClick={() => open({ type: 'audit' })}>Open workspace activity</button></>}
      </main>
    </div>
    {dialog?.type === 'intake' && <IntakeLink token={token} date={date} pump={pumpId} close={close} />}
    {dialog && dialog.type !== 'intake' && <PanelDialog key={dialog.type} title={titles[dialog.type]} close={close}>
      {conflictBanner || (error && <p className="error-banner" role="alert">{error}</p>)}
      {dialog.type === 'create' && <SettingsForm settings={selectedPump.settings} action={copyPrevious ? 'Copy schedule' : 'Create schedule'} busy={busy} submit={(settings) => void createSchedule(settings)} />}
      {dialog.type === 'settings' && plan && <SettingsForm settings={pump} busy={busy} submit={(settings) => void update({ type: 'settings', settings })} />}
      {dialog.type === 'outage' && plan && <OutageForm plan={plan} busy={busy} submit={(command) => void update(command)} />}
      {dialog.type === 'what-if' && plan && <WhatIf plan={plan} busy={busy} submit={(command) => void update(command)} />}
      {dialog.type === 'request' && plan && <RequestForm plan={plan} directory={directory} browse={() => open({ type: 'picker' })} busy={busy} submit={(command) => void update(command)} />}
      {dialog.type === 'edit' && plan && selected && <RequestForm plan={plan} edited={selected} busy={busy} submit={(command) => void update(command)} />}
      {dialog.type === 'plot' && (selected && plan ? <>
        {fairnessError && <p className="step-label" role="status">{fairnessError}</p>}
        <PlotDetails key={selected.id} plan={plan} plot={selected} busy={busy} fairness={fairness.find((entry) => entry.id === selected.id)} submit={(command) => void update(command)} share={(action) => createShare(selected.id, action)} info={() => operatorApi(token, date, pumpId).linkInfo(selected.id)}
          language={profile.workspace.profile.language} edit={() => open({ type: 'edit', id: selected.id })} />
      </> : <p>This plot was removed from the plan.</p>)}
      {dialog.type === 'picker' && <Directory token={token} select={(plot) => { setDirectory(plot); open({ type: 'request' }); }} />}
      {dialog.type === 'audit' && <AuditLog token={token} />}
      {dialog.type === 'close-plan' && <div className="dialog-form"><p>Closing publishes the final schedule and locks its requests.</p><button className="button primary" disabled={busy} onClick={() => void update({ type: 'close-plan' })}>Confirm closure</button></div>}
      {dialog.type === 'print' && <div className="dialog-form"><p>The run sheet includes a scannable link for each plot. FrostTurn issues links that do not exist yet.</p><button className="button primary" disabled={busy} onClick={() => void prepareRunSheet()}>{busy ? 'Preparing run sheet…' : 'Prepare and print'}</button></div>}
    </PanelDialog>}
    {runSheet && plan && <RunSheet plan={plan} shed={profile.workspace.profile.shed} links={runSheet} done={() => setRunSheet(null)} />}
  </div>;
}
