import { createRoot } from 'react-dom/client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { App, type Section } from './App';
import { Account } from './auth/Account';
import { useOperatorSession, type OperatorSession } from './auth/operator-session';
import { operatorApi, type WorkspaceProfile } from './client';
import { Grower } from './Grower';
import { Onboarding } from './Onboarding';
import { Sample, SampleGrower } from './Sample';
import { SignIn } from './SignIn';
import { todayInIndia } from './domain/model';
import { operatorDate, type OperatorWorkspace } from './domain/validation';
import { FIRST_PUMP_ID, type Pump } from './domain/workspace';
import { PumpManager } from './FieldTools';
import { ErrorBoundary } from './ErrorBoundary';
import { Intake, Receipt } from './GrowerRequests';
import './styles.css';

function subscribeToLinkChange(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

function currentGrowerLink() {
  return new URLSearchParams(location.hash.slice(1)).get('grower');
}

function FrostTurn() {
  const shareToken = useSyncExternalStore(subscribeToLinkChange, currentGrowerLink);
  const publicPage = /^\/(g|r|request-status)\/([^/]+)$/.exec(location.pathname);
  if (publicPage) {
    const [, kind, token] = publicPage;
    return kind === 'g' ? <Grower key={token} shareToken={token} /> : kind === 'r' ? <Intake code={token} /> : <Receipt token={token} />;
  }
  if (location.pathname === '/sample') return new URLSearchParams(location.search).get('view') === 'grower' ? <SampleGrower /> : <Sample />;
  return shareToken === null ? <Workspace /> : <Grower key={shareToken} shareToken={shareToken} />;
}

function Workspace() {
  const session = useOperatorSession();
  return session.token ? <SignedIn session={session} token={session.token} /> : <SignIn session={session} />;
}

function SignedIn({ session, token }: { session: OperatorSession; token: string }) {
  const [date, setDate] = useState(() => {
    const saved = operatorDate.safeParse(new URLSearchParams(location.search).get('date'));
    return saved.success ? saved.data : todayInIndia();
  });
  const latest = useRef(token);
  latest.current = token;
  const [profile, setProfile] = useState<WorkspaceProfile | null | undefined>(undefined);
  const [account, setAccount] = useState(false);
  const [section, setSection] = useState<Section>('plan');
  const [pumps, setPumps] = useState<Pump[]>([]);
  const [pumpId, setPumpId] = useState(() => new URLSearchParams(location.search).get('pump') ?? FIRST_PUMP_ID);
  const [pumpCursor, setPumpCursor] = useState<string | null>(null);
  const [managingPumps, setManagingPumps] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function openWorkspace() {
    setError('');
    try {
      const service = operatorApi(latest.current, '');
      const [{ profile: saved }, available] = await Promise.all([service.profile(), service.pumps()]);
      setPumps(available.pumps);
      setPumpCursor(available.cursor);
      setProfile(saved);
    }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not load your workspace.'); }
  }

  useEffect(() => { void openWorkspace(); }, []);

  function selectDate(value: string) {
    const url = new URL(location.href);
    url.searchParams.set('date', value);
    history.replaceState(null, '', url);
    setDate(value);
  }

  function selectPump(value: string) {
    const url = new URL(location.href);
    url.searchParams.set('pump', value);
    history.replaceState(null, '', url);
    setPumpId(value);
  }

  async function morePumps() {
    if (!pumpCursor) return;
    try {
      const page = await operatorApi(latest.current, '').pumps(pumpCursor);
      setPumps((current) => [...new Map([...current, ...page.pumps].map((pump) => [pump.id, pump])).values()]);
      setPumpCursor(page.cursor);
    } catch (failure) { setError((failure as Error).message); }
  }

  async function setup(workspace: OperatorWorkspace) {
    setBusy(true);
    setError('');
    const service = operatorApi(latest.current, date);
    let saved: WorkspaceProfile | undefined;
    try {
      saved = (await service.saveProfile(workspace, 0)).profile;
      await service.create(workspace.pump, true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save your workspace.');
    } finally {
      if (saved) {
        setProfile(saved);
        setPumps([{ id: FIRST_PUMP_ID, version: 0, archived: false, settings: saved.workspace.pump }]);
      }
      setBusy(false);
    }
  }

  if (profile === undefined) return <main className="opening-workspace">
    {error ? <div className="error-banner" role="alert">{error}<button className="button secondary" onClick={() => void openWorkspace()}>Retry</button></div> : <p role="status">Opening your workspace…</p>}
  </main>;
  if (!profile) return <Onboarding name={session.name} busy={busy} error={error} save={(details) => void setup(details)} signOut={() => void session.signOut().catch(() => setError('Could not sign out. Try again.'))} />;
  const pump = pumps.find((entry) => entry.id === pumpId) ?? pumps.find((entry) => !entry.archived) ?? pumps[0];
  if (!pump) return <p className="error-banner" role="alert">The pump list is unavailable. Refresh your workspace.</p>;
  return <>
    {error && <p className="error-banner" role="alert">{error}</p>}
    <App key={`${pump.id}/${date}`} token={token} profile={profile} account={() => setAccount(true)} signOut={() => void session.signOut().catch(() => setError('Could not sign out. Try again.'))} date={date} setDate={selectDate} section={section} setSection={setSection}
      pump={pump} pumps={pumps} changePump={selectPump} managePumps={() => setManagingPumps(true)} />
    {account && <Account token={token} profile={profile} setProfile={setProfile} close={() => setAccount(false)} session={session} />}
    {managingPumps && <PumpManager token={token} selected={pump} pumps={pumps} close={() => setManagingPumps(false)}
      loadMore={pumpCursor ? () => void morePumps() : undefined} setPump={(updated) => {
        setPumps((current) => [...new Map([...current, updated].map((entry) => [entry.id, entry])).values()]);
        selectPump(updated.id);
      }} />}
  </>;
}

createRoot(document.getElementById('root')!).render(<ErrorBoundary><FrostTurn /></ErrorBoundary>);
