import { useCallback, useEffect, useRef, useState } from 'react';

export type SyncResponse<T> = { changed: boolean; revision: number } & Partial<T>;
type Connection = 'checking' | 'live' | 'offline' | 'reconnecting';

export function useLiveSync<T>(enabled: boolean, poll: (revision: number | null) => Promise<SyncResponse<T>>, onUpdate: (update: SyncResponse<T>) => void, onError?: (error: unknown) => boolean) {
  const values = useRef({ poll, onUpdate, onError });
  values.current = { poll, onUpdate, onError };
  const run = useRef<(full?: boolean) => void>(() => {});
  const [status, setStatus] = useState<Connection>('checking');
  const [checked, setChecked] = useState<Date>();
  const refresh = useCallback(() => run.current(true), []);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let inFlight = false;
    let queued = false;
    let revision: number | null = null;
    let failures = 0;
    let timer = 0;
    const visible = () => document.visibilityState === 'visible';
    const stop = () => window.clearTimeout(timer);
    async function tick(full = false) {
      stop();
      if (!active || !visible()) return;
      if (!navigator.onLine) { setStatus('offline'); return; }
      if (inFlight) { queued ||= full; return; }
      inFlight = true;
      let permanent = false;
      try {
        const result = await values.current.poll(full ? null : revision);
        if (!active) return;
        revision = result.revision;
        if (result.changed) values.current.onUpdate(result);
        failures = 0;
        setChecked(new Date());
        setStatus('live');
      } catch (error) {
        if (!active) return;
        permanent = values.current.onError?.(error) ?? false;
        failures += 1;
        setStatus(navigator.onLine ? 'reconnecting' : 'offline');
      } finally {
        inFlight = false;
        if (!active || !visible() || !navigator.onLine || permanent) return;
        const again = queued;
        queued = false;
        const delay = failures ? Math.min(30000, 3000 * 2 ** failures) + Math.random() * 750 : 3000;
        timer = window.setTimeout(() => void tick(again), again ? 0 : delay);
      }
    }
    const recheck = () => { if (visible()) void tick(); else stop(); };
    run.current = (full) => void tick(full);
    void tick();
    window.addEventListener('focus', recheck);
    window.addEventListener('online', recheck);
    window.addEventListener('offline', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      active = false;
      stop();
      window.removeEventListener('focus', recheck);
      window.removeEventListener('online', recheck);
      window.removeEventListener('offline', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [enabled]);
  return { status, checked, refresh };
}
