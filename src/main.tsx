import { createRoot } from 'react-dom/client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { App } from './App';
import { Account } from './auth/Account';
import { useOperatorSession, type OperatorSession } from './auth/operator-session';
import { operatorApi, type WorkspaceProfile } from './client';
import { Grower } from './Grower';
import { Onboarding } from './Onboarding';
import { Sample } from './Sample';
import { SignIn } from './SignIn';
import { todayInIndia } from './domain/model';
import { operatorDate, type OperatorWorkspace } from './domain/validation';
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
  if (location.pathname === '/sample') return <Sample />;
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function openWorkspace() {
    setError('');
    try { setProfile((await operatorApi(latest.current, '').profile()).profile); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not load your workspace.'); }
  }

  useEffect(() => { void openWorkspace(); }, []);

  function selectDate(value: string) {
    const url = new URL(location.href);
    url.searchParams.set('date', value);
    history.replaceState(null, '', url);
    setDate(value);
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
      if (saved) setProfile(saved);
      setBusy(false);
    }
  }

  if (profile === undefined) return <main className="opening-workspace">
    {error ? <div className="error-banner" role="alert">{error}<button className="button secondary" onClick={() => void openWorkspace()}>Retry</button></div> : <p role="status">Opening your workspace…</p>}
  </main>;
  if (!profile) return <Onboarding name={session.name} busy={busy} error={error} save={(details) => void setup(details)} signOut={() => void session.signOut().catch(() => setError('Could not sign out. Try again.'))} />;
  return <>
    {error && <p className="error-banner" role="alert">{error}</p>}
    <App key={date} token={token} profile={profile} account={() => setAccount(true)} date={date} setDate={selectDate} />
    {account && <Account token={token} profile={profile} setProfile={setProfile} close={() => setAccount(false)} session={session} />}
  </>;
}

createRoot(document.getElementById('root')!).render(<FrostTurn />);
