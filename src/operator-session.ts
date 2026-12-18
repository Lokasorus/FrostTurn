import { useEffect, useRef, useState } from 'react';
import type { UserManager } from 'oidc-client-ts';
import { api } from './client';
import type { OperatorAuthConfig } from './domain/model';

const localSessionKey = 'frostturn-local-operator';

export function useOperatorSession() {
  const manager = useRef<UserManager | null>(null);
  const [auth, setAuth] = useState<OperatorAuthConfig | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const cleanups: Array<() => void> = [];

    void (async () => {
      try {
        const configuration = (await api.config()).auth;
        if (!active) return;
        setAuth(configuration);
        if (configuration?.mode === 'local') {
          setToken(sessionStorage.getItem(localSessionKey) ? 'local-operator' : null);
        } else if (configuration?.mode === 'cognito') {
          const { UserManager } = await import('oidc-client-ts');
          if (!active) return;
          const client = new UserManager({
            authority: configuration.authority,
            client_id: configuration.clientId,
            redirect_uri: `${location.origin}/`,
            response_type: 'code',
            scope: 'openid email',
          });
          manager.current = client;
          cleanups.push(client.events.addUserLoaded((user) => { if (active) setToken(user.access_token); }));
          cleanups.push(client.events.addUserUnloaded(() => { if (active) setToken(null); }));
          cleanups.push(client.events.addAccessTokenExpired(() => { if (active) setToken(null); }));
          const parameters = new URLSearchParams(location.search);
          const callback = parameters.has('state') && (parameters.has('code') || parameters.has('error'));
          try {
            const user = callback ? await client.signinRedirectCallback() : await client.getUser();
            if (active) setToken(user && !user.expired ? user.access_token : null);
          } finally {
            if (callback) history.replaceState(null, '', `${location.pathname}${location.hash}`);
          }
        }
      } catch {
        if (active) setError('Operator sign-in could not load. Refresh this page and try again.');
      } finally {
        if (active) setPending(false);
      }
    })();

    return () => {
      active = false;
      for (const cleanup of cleanups) cleanup();
      manager.current?.stopSilentRenew();
    };
  }, []);

  async function signIn() {
    setError('');
    if (auth?.mode === 'local') {
      sessionStorage.setItem(localSessionKey, 'yes');
      setToken('local-operator');
      return;
    }
    try { await manager.current?.signinRedirect(); }
    catch { setError('Could not open sign-in. Try again.'); }
  }

  async function signOut() {
    setError('');
    if (auth?.mode === 'local') {
      sessionStorage.removeItem(localSessionKey);
      setToken(null);
    } else if (auth?.mode === 'cognito') {
      try {
        await manager.current?.removeUser();
        const destination = new URL(auth.logoutUrl);
        destination.searchParams.set('client_id', auth.clientId);
        destination.searchParams.set('logout_uri', `${location.origin}/`);
        location.assign(destination);
      } catch { setError('Sign-out could not finish. Try again.'); }
    }
  }

  return { token, pending, error, available: auth !== null, signIn, signOut };
}

export type OperatorSession = ReturnType<typeof useOperatorSession>;
