import { RefreshCw } from 'lucide-react';
import type { useLiveSync } from './hooks/useLiveSync';

export function LiveStatus({ sync, hindi = false }: { sync: ReturnType<typeof useLiveSync>; hindi?: boolean }) {
  const strings = hindi ? { checking: 'जाँच हो रही है…', live: 'लाइव', offline: 'ऑफ़लाइन · रुका हुआ', reconnecting: 'फिर से जुड़ रहा है…' }
    : { checking: 'Checking…', live: 'Live', offline: 'Paused (offline)', reconnecting: 'Reconnecting…' };
  return <div className="live-status">
    <span role="status" className="status-pill"><i data-live={sync.status === 'live'} />{strings[sync.status]}</span>
    {sync.checked && <time dateTime={sync.checked.toISOString()}>{sync.checked.toLocaleTimeString(hindi ? 'hi-IN' : 'en-IN', { timeZone: 'Asia/Kolkata' })} IST</time>}
    <button className="button secondary" onClick={sync.refresh}><RefreshCw size={16} />{hindi ? 'फिर से देखें' : 'Refresh'}</button>
  </div>;
}
