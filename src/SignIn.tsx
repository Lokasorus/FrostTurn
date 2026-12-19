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
            {session.pending ? 'Loading sign-in…' : 'Sign in'}<ArrowRight size={17} />
          </button>
          {session.client && <button className="button secondary" onClick={() => setEntry('signup')}>Create operator account</button>}
        </div>
        <a className="sample-link" href="/sample">Try interactive sample (read-only)<ArrowRight size={15} /></a>
        {session.error && <p className="error-banner" role="alert">{session.error}</p>}
      </section>
      <div className="sign-in-visual"><div className="sign-in-field" aria-hidden="true" /><CompareSample /></div>
    </div>
    {entry && <AuthForm initialStep={entry} session={session} onClose={() => setEntry(null)} />}
  </main>;
}
