import { useEffect, useId, useState, type FormEvent } from 'react';
import { DialogActions, PanelDialog } from '../Dialogs';
import { operatorApi, type WorkspaceProfile } from '../client';
import { ProfileFields, readProfile } from '../Onboarding';
import { authError, PasswordRules, validPassword } from './password';
import type { OperatorSession } from './operator-session';

export function Account({ token, profile, setProfile, close, session }: {
  token: string; profile: WorkspaceProfile; setProfile: (profile: WorkspaceProfile) => void; close: () => void; session: OperatorSession;
}) {
  const [mode, setMode] = useState<'profile' | 'password' | 'signout'>('profile');
  const formId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [password, setPassword] = useState('');
  const [sms, setSms] = useState('');

  useEffect(() => {
    void operatorApi(token, '').notifications().then((status) => setSms(status.smsReason)).catch((failure) => setSms(`Notification settings are unavailable. ${(failure as Error).message}`));
  }, [token]);

  function open(next: typeof mode) { setMode(next); setPassword(''); setError(''); setNotice(''); }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (mode === 'password' && session.client) {
        const form = new FormData(event.currentTarget);
        await session.client.updatePassword({ oldPassword: String(form.get('current')), newPassword: password });
        open('profile');
        setNotice('Password updated.');
      } else {
        const result = await operatorApi(token, '').saveProfile({ ...profile.workspace, profile: readProfile(event.currentTarget) }, profile.version);
        setProfile(result.profile);
        setNotice('Profile saved.');
      }
    } catch (failure) { setError(mode === 'password' ? authError(failure) : failure instanceof Error ? failure.message : 'Could not save your profile.'); }
    finally { setBusy(false); }
  }

  async function endSession(global: boolean) {
    setBusy(true);
    setError('');
    try { await session.signOut(global); }
    catch (failure) { setError(authError(failure)); }
    finally { setBusy(false); }
  }

  return <PanelDialog title={mode === 'password' ? 'Change password' : mode === 'signout' ? 'Sign out all devices?' : 'Account settings'} close={() => { if (!busy) close(); }}>
    {notice && <p role="status">{notice}</p>}
    {error && <p className="error-banner" role="alert">{error}</p>}
    {mode === 'profile' && <>
      {session.email && <p>{session.email}</p>}
      <form id={formId} className="dialog-form" onSubmit={save}><ProfileFields key={profile.version} profile={profile.workspace.profile} /></form>
      <div className="detail-actions">
        {session.client && <button className="button secondary" disabled={busy} onClick={() => open('password')}>Change password</button>}
        {session.client && <button className="button text-button danger" disabled={busy} onClick={() => open('signout')}>Sign out all devices</button>}
      </div>
      {sms && <p className="step-label">{sms}</p>}
      <DialogActions><button form={formId} className="button primary" disabled={busy}>Save profile</button><button className="button secondary" disabled={busy} onClick={() => void endSession(false)}>Sign out</button></DialogActions>
    </>}
    {mode === 'password' && <form id={formId} className="dialog-form" onSubmit={save}>
      <label>Current password<input type="password" name="current" autoComplete="current-password" required /></label>
      <label>New password<input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
      <PasswordRules value={password} />
      <DialogActions><button form={formId} className="button primary" disabled={busy || !validPassword(password)}>Update password</button></DialogActions>
    </form>}
    {mode === 'signout' && <div className="dialog-form"><p>Cognito will revoke other sessions. You will need to sign in again on each device.</p><button className="button secondary danger" disabled={busy} onClick={() => void endSession(true)}>Confirm sign-out</button></div>}
    {mode !== 'profile' && <button className="button text-button" disabled={busy} onClick={() => open('profile')}>Back to account settings</button>}
  </PanelDialog>;
}
