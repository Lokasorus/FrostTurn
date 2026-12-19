import { useEffect, useState } from 'react';

export function OfflineStatus({ language = 'en' }: { language?: 'en' | 'hi' }) {
  const [online, setOnline] = useState(navigator.onLine);
  const [update, setUpdate] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    const connected = () => setOnline(navigator.onLine);
    const reload = () => { if (sessionStorage.getItem('frostturn-apply-update')) { sessionStorage.removeItem('frostturn-apply-update'); location.reload(); } };
    window.addEventListener('online', connected);
    window.addEventListener('offline', connected);
    if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('controllerchange', reload);
    let active = true;
    if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('/sw.js').then((registration) => {
      if (!active) return;
      const ready = () => { if (active && registration.waiting && navigator.serviceWorker.controller) setUpdate(registration.waiting); };
      ready();
      registration.addEventListener('updatefound', () => registration.installing?.addEventListener('statechange', ready));
    }).catch(() => {});
    return () => {
      active = false;
      window.removeEventListener('online', connected);
      window.removeEventListener('offline', connected);
      if ('serviceWorker' in navigator) navigator.serviceWorker.removeEventListener('controllerchange', reload);
    };
  }, []);
  if (online && !update) return null;
  const hindi = language === 'hi';
  return <div className="network-status" role="status" lang={language}>
    {!online && (hindi ? 'इंटरनेट कनेक्शन नहीं है।' : 'You’re offline.')}
    {update && <button className="button secondary" onClick={() => {
      sessionStorage.setItem('frostturn-apply-update', 'true');
      update.postMessage('FROSTTURN_APPLY_UPDATE');
    }}>{hindi ? 'नया संस्करण खोलें' : 'Reload for an update'}</button>}
  </div>;
}
