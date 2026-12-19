import { useEffect, useState, type FormEvent } from 'react';
import { PanelDialog } from '../Dialogs';
import { authError, PasswordRules, validPassword } from './password';
import type { OperatorSession } from './operator-session';

export type Entry = 'signin' | 'signup';
type Step = Entry | 'verify' | 'forgot' | 'reset' | 'new-password' | 'mfa';
const titles: Record<Step, string> = {
  signin: 'Sign in', signup: 'Create operator account', verify: 'Verify your email', forgot: 'Reset your password',
  reset: 'Enter the recovery code', 'new-password': 'Choose a new password', mfa: 'Confirm your sign-in',
};

export function AuthForm({ session, initialStep, onClose }: { session: OperatorSession; initialStep: Entry; onClose: () => void }) {
  const [step, setStep] = useState<Step>(initialStep);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [requiredName, setRequiredName] = useState(false);
  const newPassword = ['signup', 'reset', 'new-password'].includes(step);
  const { client } = session;

  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  function show(next: Step, notice = '') {
    setStep(next);
    setPassword('');
    setError('');
    setMessage(notice);
  }

  async function nextSignIn(result: Awaited<ReturnType<NonNullable<typeof client>['signIn']>>) {
    if (result.isSignedIn) { await session.startSession(); return; }
    switch (result.nextStep.signInStep) {
      case 'CONFIRM_SIGN_UP': show('verify', 'Enter the code from your email or request a new one.'); return;
      case 'RESET_PASSWORD': show('forgot', 'Your password must be reset before signing in.'); return;
      case 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED':
        setRequiredName(result.nextStep.missingAttributes?.includes('name') ?? false);
        show('new-password'); return;
      case 'CONFIRM_SIGN_IN_WITH_EMAIL_CODE':
      case 'CONFIRM_SIGN_IN_WITH_SMS_CODE':
      case 'CONFIRM_SIGN_IN_WITH_TOTP_CODE': show('mfa', 'Enter the sign-in code from your authenticator or verification message.'); return;
      default: setError('This account requires a sign-in method that FrostTurn cannot complete. Contact your account administrator.');
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || busy) return;
    const fields = new FormData(event.currentTarget);
    const username = email.trim().toLowerCase();
    const code = String(fields.get('code') ?? '');
    const name = String(fields.get('name') ?? '').trim();
    const phone = String(fields.get('phone') ?? '').trim();
    setBusy(true);
    setError('');
    try {
      switch (step) {
        case 'signin': await nextSignIn(await client.signIn({ username, password })); break;
        case 'signup': {
          const result = await client.signUp({ username, password, options: { userAttributes: { email: username, name, ...(phone ? { phone_number: phone } : {}) } } });
          if (result.isSignUpComplete) show('signin', 'Your account is ready. Sign in to continue.');
          else { setCooldown(30); show('verify', 'We sent a six-digit code to your email. Check your spam or junk folder if it does not arrive.'); }
          break;
        }
        case 'verify':
          await client.confirmSignUp({ username, confirmationCode: code });
          show('signin', 'Email verified. Sign in to set up your workspace.');
          break;
        case 'forgot':
          await client.resetPassword({ username });
          setCooldown(30);
          show('reset', 'If this email has an account, Cognito will send a recovery code.');
          break;
        case 'reset':
          await client.confirmResetPassword({ username, confirmationCode: code, newPassword: password });
          show('signin', 'Password updated. Sign in with your new password.');
          break;
        case 'new-password':
          await nextSignIn(await client.confirmSignIn({ challengeResponse: password, options: name ? { userAttributes: { name } } : undefined }));
          break;
        case 'mfa': await nextSignIn(await client.confirmSignIn({ challengeResponse: code })); break;
      }
    } catch (failure) {
      if (failure instanceof Error && failure.name === 'UserNotConfirmedException' && step === 'signin') show('verify', 'Enter the code from your email or request a new one.');
      else if (step === 'forgot' && failure instanceof Error && failure.name === 'UserNotFoundException') show('reset', 'If this email has an account, Cognito will send a recovery code.');
      else setError(authError(failure));
    } finally { setBusy(false); }
  }

  async function resend() {
    if (!client || cooldown || busy) return;
    setBusy(true);
    setError('');
    try {
      if (step === 'verify') await client.resendSignUpCode({ username: email.trim().toLowerCase() });
      else await client.resetPassword({ username: email.trim().toLowerCase() });
      setMessage('Check your inbox for the latest code.');
      setCooldown(30);
    } catch (failure) { setError(authError(failure)); }
    finally { setBusy(false); }
  }

  return <PanelDialog title={titles[step]} close={() => { if (!busy) onClose(); }}>
    {message && <p role="status">{message}</p>}
    {error && <p className="error-banner" role="alert">{error}</p>}
    <form key={step} className="dialog-form" onSubmit={submit}>
      {(step === 'signup' || (step === 'new-password' && requiredName)) && <label>Full name<input name="name" minLength={2} maxLength={60} autoComplete="name" required /></label>}
      {(['signin', 'signup', 'forgot'] as Step[]).includes(step) && <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" maxLength={254} required /></label>}
      {step === 'signup' && <label>Phone (optional)<input name="phone" type="tel" autoComplete="tel" pattern="[+][1-9][0-9]{7,14}" placeholder="+91…" /></label>}
      {(['verify', 'reset', 'mfa'] as Step[]).includes(step) && <label>Six-digit code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>}
      {(newPassword || step === 'signin') && <label>{newPassword ? 'New password' : 'Password'}<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={newPassword ? 'new-password' : 'current-password'} maxLength={256} required /></label>}
      {newPassword && <PasswordRules value={password} />}
      <button className="button primary" disabled={busy || (newPassword && !validPassword(password))}>{busy ? 'Please wait…' : titles[step]}</button>
    </form>
    <div className="detail-actions">
      {step === 'signin' && <button className="button text-button" disabled={busy} onClick={() => show('forgot')}>Forgot password?</button>}
      {(step === 'verify' || step === 'reset') && <button className="button text-button" disabled={busy || cooldown > 0} onClick={() => void resend()}>{cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}</button>}
      {step !== 'signin' && <button className="button text-button" disabled={busy} onClick={() => show('signin')}>Back to sign in</button>}
    </div>
  </PanelDialog>;
}
