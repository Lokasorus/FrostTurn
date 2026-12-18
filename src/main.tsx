import { createRoot } from 'react-dom/client';
import { useState, useSyncExternalStore } from 'react';
import { App } from './App';
import { Grower } from './Grower';
import { todayInIndia } from './domain/model';
import { useOperatorSession } from './operator-session';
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
  return shareToken === null ? <Workspace /> : <Grower key={shareToken} shareToken={shareToken} />;
}

function Workspace() {
  const session = useOperatorSession();
  const [date, setDate] = useState(todayInIndia);
  return <App key={session.token ? date : 'sample'} session={session} date={date} setDate={setDate} />;
}

createRoot(document.getElementById('root')!).render(<FrostTurn />);
