import { useState } from 'react';
import { ArrowRight, Droplets } from 'lucide-react';
import { AuthForm, type Entry } from './auth/AuthForm';
import type { OperatorSession } from './auth/operator-session';
import { CompareSample } from './Sample';

export function SignIn({ session }: { session: OperatorSession }) {
  const [entry, setEntry] = useState<Entry | null>(null);
  return <main className="sign-in">
    <header><a className="brand" href="/"><span className="brand-mark"><Droplets size={21} /></span>FrostTurn</a></header>
    <div className="sign-in-layout">
      <section className="sign-in-content">
        <h1>Plan your shared pump turns</h1>
        <p>Set operating hours, fit plot requests around outages, and share each grower’s turn in Hindi or English.</p>
        <div className="sign-in-actions">
          <button className="button primary" disabled={session.pending || (!session.client && !session.local)} onClick={() => {
            if (import.meta.env.DEV && session.local) session.startLocal?.();
            else setEntry('signin');
          }}>
            {session.pending ? 'Loading sign-in…' : 'Operator sign in'}<ArrowRight size={17} />
          </button>
          {session.client && <button className="button secondary" onClick={() => setEntry('signup')}>Create operator account</button>}
        </div>
        <a className="sample-link" href="/sample">Try interactive sample (read-only)<ArrowRight size={15} /></a>
        <div className="grower-entry">
          <h2>For farmers and growers</h2>
          <p>Open your pump’s request link to ask for a turn, or use your personal ticket to check your schedule.</p>
          <a className="sample-link" href="/sample?view=grower">View a sample grower ticket<ArrowRight size={15} /></a>
        </div>
        {session.error && <p className="error-banner" role="alert">{session.error}</p>}
      </section>
      <div className="sign-in-visual"><div className="sign-in-field"><a className="photo-credit" href="https://commons.wikimedia.org/wiki/File:Blooming_mustard_(Brassica_juncea,_Sarso)_field_along_a_village_path_in_winter_morning_mist,_India.jpg" target="_blank" rel="noreferrer">Mustard field photo by Gkm563 · CC0</a></div><CompareSample /></div>
    </div>
    {entry && <AuthForm initialStep={entry} session={session} onClose={() => setEntry(null)} />}
  </main>;
}
