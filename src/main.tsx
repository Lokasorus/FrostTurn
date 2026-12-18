import { createRoot } from 'react-dom/client';
import { useSyncExternalStore } from 'react';
import { App } from './App';
import { Grower } from './Grower';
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
  return shareToken === null ? <App /> : <Grower key={shareToken} shareToken={shareToken} />;
}

createRoot(document.getElementById('root')!).render(<FrostTurn />);
