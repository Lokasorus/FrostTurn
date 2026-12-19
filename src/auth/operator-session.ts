import { useEffect, useRef, useState } from 'react';
import type { CognitoAuth } from 'amazon-cognito-identity-js';
import { api, setOperatorRefresh } from '../client';

export function useOperatorSession() {
  const [client, setClient] = useState<CognitoAuth | null>(null);
  const [pending, setPending] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [logout, setLogout] = useState<URL | null>(null);
  const [identityEndpoint, setIdentityEndpoint] = useState('');
  const [local, setLocal] = useState(false);
  const refreshInFlight = useRef<Promise<string | null> | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { auth } = await api.config();
        if (!active) return;
        if (auth?.mode === 'cognito') {
          const { CognitoAuth } = await import('amazon-cognito-identity-js');
          if (!active) return;
          const tokens = new Map<string, string>();
          setClient(new CognitoAuth({
            userPoolId: auth.poolId,
            clientId: auth.clientId,
            tokenStorage: { getItem: async (key) => tokens.get(key) ?? null, setItem: async (key, value) => { tokens.set(key, value); }, removeItem: async (key) => { tokens.delete(key); } },
            refreshStrategy: 'strict',
          }));
          const url = new URL(auth.logoutUrl);
          url.searchParams.set('client_id', auth.clientId);
          url.searchParams.set('logout_uri', `${location.origin}/`);
          setLogout(url);
          setIdentityEndpoint(`https://cognito-idp.${auth.poolId.split('_')[0]}.amazonaws.com/`);
        } else if (import.meta.env.DEV && auth?.mode === 'local') {
          setLocal(true);
          if (sessionStorage.getItem('frostturn-test-session')) {
            setToken('local-operator');
            setName('Local operator');
          }
        } else {
          throw new Error('Cognito is not configured.');
        }
      } catch (failure) {
        if (active) setError(failure instanceof Error ? failure.message : 'Could not load operator sign-in.');
      } finally {
        if (active) setPending(false);
      }
    })();
    return () => { active = false; };
  }, []);

  async function startSession() {
    if (!client) return;
    const { tokens } = await client.fetchAuthSession();
    if (!tokens) throw new Error('Cognito did not start a session. Sign in again.');
    setToken(tokens.accessToken.toString());
    setEmail(String(tokens.idToken?.payload.email ?? ''));
    setName(String(tokens.idToken?.payload.name ?? ''));
    setError('');
  }

  useEffect(() => {
    if (!client || !token) return;
    let active = true;
    const refresh = (forceRefresh: boolean) => {
      refreshInFlight.current ??= (async () => {
        const { tokens } = await client.fetchAuthSession({ forceRefresh });
        const latest = tokens?.accessToken.toString() ?? null;
        if (active) {
          setToken(latest);
          if (!latest) setError('Your session ended. Sign in to return to your schedule.');
        }
        return latest;
      })().finally(() => { refreshInFlight.current = null; });
      return refreshInFlight.current;
    };
    setOperatorRefresh(async () => {
      try { return await refresh(true); }
      catch (failure) {
        if (failure instanceof Error && ['UserNotFoundException', 'TokenRevokedException', 'UserNotConfirmedException', 'PasswordResetRequiredException'].includes(failure.name)) {
          if (active) { setToken(null); setError('Your session ended. Sign in again.'); }
          return null;
        }
        throw new Error('Session refresh could not reach Cognito. Try again.');
      }
    });
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh(false).catch(() => {}); }, 30_000);
    return () => { active = false; window.clearInterval(timer); setOperatorRefresh(undefined); };
  }, [client, Boolean(token)]);

  async function signOut(global = false) {
    if (import.meta.env.DEV && local) sessionStorage.removeItem('frostturn-test-session');
    else if (client) {
      if (global) {
        const { tokens } = await client.fetchAuthSession();
        if (!tokens) throw new Error('There is no active Cognito session.');
        const response = await fetch(identityEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-amz-json-1.1', 'X-Amz-Target': 'AWSCognitoIdentityProviderService.GlobalSignOut' },
          body: JSON.stringify({ AccessToken: tokens.accessToken.toString() }),
        });
        if (!response.ok) throw new Error('Cognito could not revoke the other sessions.');
      }
      await client.signOut();
    }
    setToken(null);
    setName('');
    setEmail('');
    setError('');
    if (global && logout) location.assign(logout);
  }

  return {
    client, token, pending, error, name, email, local, startSession, signOut,
    ...(import.meta.env.DEV ? { startLocal: () => {
      if (!local) return;
      sessionStorage.setItem('frostturn-test-session', 'yes');
      setName('Local operator');
      setToken('local-operator');
    } } : {}),
  };
}

export type OperatorSession = ReturnType<typeof useOperatorSession>;
