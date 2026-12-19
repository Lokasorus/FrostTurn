import { Component, type ReactNode } from 'react';

export class ErrorBoundary extends Component<{ children: ReactNode }, { reference: string | null }> {
  state = { reference: null };

  static getDerivedStateFromError() {
    return { reference: crypto.randomUUID() };
  }

  render() {
    if (this.state.reference) return <main className="opening-workspace"><section className="panel onboarding-panel" role="alert">
      <h1>FrostTurn could not open this screen</h1>
      <p>Reload to try again. Reference {this.state.reference}</p>
      <button className="button primary" onClick={() => location.reload()}>Reload FrostTurn</button>
    </section></main>;
    return this.props.children;
  }
}
