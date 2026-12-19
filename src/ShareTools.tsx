import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Clipboard, ExternalLink, QrCode, RotateCw, Share2, Unlink } from 'lucide-react';
import { ApiError } from './client';
import { shareText, type Language } from './domain/grower-text';
import type { Plot } from './domain/model';

export type LinkAction = 'issue' | 'reveal' | 'rotate' | 'revoke';
export type LinkInfo = { active: boolean; expiresAt: number | null; state: 'Active' | 'Legacy' | 'Rotated/Replaced' | 'Revoked' | 'Expired' | 'Not issued'; ticket?: { name: string; date: string; range?: { start: number; end: number } } };

export function QrImage({ url, label }: { url: string; label: string }) {
  const code = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const size = code.modules.size;
  const runs: string[] = [];
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) if (code.modules.get(row, column)) runs.push(`M${column},${row}h1v1h-1z`);
  }
  return <svg className="grower-qr" viewBox={`-4 -4 ${size + 8} ${size + 8}`} role="img" aria-label={label} shapeRendering="crispEdges">
    <rect x="-4" y="-4" width={size + 8} height={size + 8} fill="#fff" /><path d={runs.join('')} fill="#111" />
  </svg>;
}

export function ShareTools({ plot, language, manage, info }: { plot: Plot; language: Language; manage: (action: LinkAction) => Promise<string | null>; info: () => Promise<LinkInfo> }) {
  const [active, setActive] = useState(false);
  const [pending, setPending] = useState(true);
  const [link, setLink] = useState('');
  const [qr, setQr] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState<'revoke' | 'rotate'>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [ticket, setTicket] = useState<LinkInfo['ticket']>();
  const [linkState, setLinkState] = useState<LinkInfo['state']>();

  useEffect(() => {
    let mounted = true;
    void info().then((state) => { if (mounted) { setActive(state.active); setTicket(state.ticket); setLinkState(state.state); } }).catch((failure) => {
      if (mounted && !(failure instanceof ApiError && failure.code === 'PUBLISH_REQUIRED')) setError((failure as Error).message);
    }).finally(() => { if (mounted) setPending(false); });
    return () => { mounted = false; };
  }, [plot.id]);

  async function execute(action: LinkAction) {
    setPending(true);
    setError('');
    setNotice('');
    try {
      const next = await manage(action);
      setLink(next ?? '');
      setQr(false);
      setCopied(false);
      const state = await info();
      setActive(state.active);
      setLinkState(state.state);
      setNotice(action === 'revoke' ? 'Grower link revoked.' : action === 'rotate' ? 'Grower link rotated.' : '');
      setConfirm(undefined);
    } catch (failure) { setError((failure as Error).message); }
    finally { setPending(false); }
  }

  return <div className="share-tools">
    {linkState && <p className="step-label">Grower link · {linkState}{linkState === 'Legacy' ? ' schedule' : ''}</p>}
    {error && <p className="error-banner" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="detail-actions">
      <button className="button primary" disabled={pending} onClick={() => void execute(active ? 'reveal' : 'issue')}><ExternalLink size={16} />{active ? 'Reveal grower link' : 'Create grower link'}</button>
      {active && <><button className="button secondary" disabled={pending} onClick={() => setConfirm('rotate')}><RotateCw size={16} />Rotate link</button>
        <button className="button text-button danger" disabled={pending} onClick={() => setConfirm('revoke')}><Unlink size={16} />Revoke link</button></>}
    </div>
    {confirm && <div className="error-banner link-confirm"><p>{confirm === 'rotate' ? 'Replace this link? The old link and QR code will stop working.' : 'Revoke access for anyone using this link?'}</p>
      <button className="button secondary danger" disabled={pending} onClick={() => void execute(confirm)}>Confirm {confirm === 'revoke' ? 'revocation' : 'rotation'}</button>
      <button className="button secondary" onClick={() => setConfirm(undefined)}>Cancel</button>
    </div>}
    {link && <div className="share-result">
      <label htmlFor="grower-link">Grower link</label><input id="grower-link" readOnly value={link} onFocus={(event) => event.currentTarget.select()} />
      <div>
        <button className="button secondary" onClick={async () => {
          try { await navigator.clipboard.writeText(link); setCopied(true); } catch { document.querySelector<HTMLInputElement>('#grower-link')?.select(); }
        }}><Clipboard size={16} />{copied ? 'Copied' : 'Copy link'}</button>
        <button className="button secondary" aria-expanded={qr} onClick={() => setQr(!qr)}><QrCode size={16} />{qr ? 'Hide QR code' : 'Show QR code'}</button>
        {typeof navigator.share === 'function' && <button className="button secondary" onClick={() => void navigator.share({
          title: 'FrostTurn', text: ticket ? shareText(ticket, language, '').trim() : undefined, url: link,
        }).catch((failure) => { if (failure.name !== 'AbortError') setError('Use Copy link to share this ticket.'); })}><Share2 size={16} />Share link</button>}
        <a className="button text-button" href={link} target="_blank" rel="noreferrer">Open grower view<ExternalLink size={15} /></a>
      </div>
      {qr && <div className="qr-panel"><QrImage url={link} label={`Grower QR code for ${plot.name}`} /><p>Scan to open this plot’s schedule.</p></div>}
    </div>}
  </div>;
}
