import type { Command, GrowerView, OperatorAuthConfig, PlanSettings, PlanView } from './domain/model';

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

async function send<T>(path: string, method: string, token?: string, body?: object): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' });
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (body) headers.set('Content-Type', 'application/json');
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  } catch {
    throw new ApiError(0, 'Check your connection and try again.');
  }
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new ApiError(response.status, response.status === 429 ? 'Too many requests. Wait a moment and try again.' : error.error ?? 'Could not reach FrostTurn. Try again.');
  }
  return response.json() as Promise<T>;
}

export const api = {
  config: () => send<{ auth: OperatorAuthConfig | null }>('config', 'GET'),
  create: () => send<{ plan: PlanView; token: string }>('plans', 'POST'),
  plan: (token: string) => send<{ plan: PlanView }>('plan', 'GET', token),
  update: (token: string, version: number, command: Command) => send<{ plan: PlanView }>('plan', 'PATCH', token, { version, command }),
  share: (token: string, plotId: string) => send<{ token: string }>('share', 'POST', token, { plotId }),
  grower: (token: string) => send<GrowerView>('grower', 'GET', token),
};

export function operatorApi(token: string, date: string) {
  const url = (operation: string) => `operator/${operation}?date=${encodeURIComponent(date)}`;
  return {
    plan: () => send<{ plan: PlanView | null }>(url('plan'), 'GET', token),
    dates: () => send<{ dates: string[] }>('operator/dates', 'GET', token),
    create: (settings: PlanSettings) => send<{ plan: PlanView }>(url('plan'), 'PUT', token, settings),
    update: (version: number, command: Command) => send<{ plan: PlanView }>(url('plan'), 'PATCH', token, { version, command }),
    share: (plotId: string) => send<{ token: string }>(url('share'), 'POST', token, { plotId }),
  };
}
