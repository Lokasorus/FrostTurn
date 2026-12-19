import { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { api } from './client';
import { audioScript, type Language } from './domain/grower-text';
import type { GrowerView } from './domain/model';

export function GrowerAudio({ token, view, language }: { token: string; view: GrowerView; language: Language }) {
  const [loading, setLoading] = useState(false);
  const [source, setSource] = useState('');
  const [expiry, setExpiry] = useState(0);
  const [fallback, setFallback] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const player = useRef<HTMLAudioElement>(null);
  const active = useRef(true);
  const renewal = useRef(false);
  const hindi = language === 'hi';

  useEffect(() => {
    active.current = true;
    const track = player.current;
    return () => {
      active.current = false;
      track?.pause();
      if ('speechSynthesis' in window) speechSynthesis.cancel();
    };
  }, []);

  function localVoice() {
    if (!active.current) return;
    setSource('');
    setLoading(false);
    if (!('speechSynthesis' in window)) {
      setFallback(hindi ? 'इस डिवाइस पर आवाज़ उपलब्ध नहीं है।' : 'Audio is unavailable on this device.');
      return;
    }
    const voice = new SpeechSynthesisUtterance(audioScript(view, language));
    voice.lang = hindi ? 'hi-IN' : 'en-IN';
    voice.onend = () => setSpeaking(false);
    voice.onerror = () => { setSpeaking(false); setFallback(hindi ? 'इस डिवाइस पर आवाज़ उपलब्ध नहीं है।' : 'Audio is unavailable on this device.'); };
    setFallback(hindi ? 'डिवाइस की आवाज़ का उपयोग हो रहा है।' : 'Using this device’s voice.');
    setSpeaking(true);
    speechSynthesis.speak(voice);
  }

  async function listen(renew = false) {
    if (speaking) { speechSynthesis.cancel(); setSpeaking(false); return; }
    if (!renew) renewal.current = false;
    setFallback('');
    setLoading(true);
    try {
      if (!navigator.onLine) { localVoice(); return; }
      const response = await api.audio(token, language);
      if (active.current) { setSource(response.url); setExpiry(response.expiresAt); }
    } catch { localVoice(); }
    finally { if (active.current) setLoading(false); }
  }
  function recover() {
    if (renewal.current) { localVoice(); return; }
    renewal.current = true;
    void listen(true);
  }

  return <div className="grower-audio">
    {source ? <audio ref={player} controls autoPlay src={source} onEnded={() => setSource('')} onError={recover} onPlay={(event) => {
      if (expiry && expiry <= Date.now() / 1000) { event.currentTarget.pause(); recover(); }
    }} />
      : <button className="button primary" disabled={loading} onClick={() => void listen()}><Volume2 size={18} />{loading ? (hindi ? 'आवाज़ तैयार हो रही है…' : 'Loading audio…') : speaking ? (hindi ? 'रोकें' : 'Stop') : hindi ? 'सुनें' : 'Listen'}</button>}
    {fallback && <p className="step-label" role="status">{fallback}</p>}
  </div>;
}
