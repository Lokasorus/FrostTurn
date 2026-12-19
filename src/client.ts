import type { Command, GrowerView, OperatorAuthConfig, PlanSettings, PlanView } from './domain/model';
import type { OperatorWorkspace } from './domain/validation';

export class ApiError extends Error {
  constructor(public readonly status: number, message: string, public readonly code?: string, public readonly requestId?: string) {
    super(requestId && status >= 500 ? `${message} Reference: ${requestId}` : message);
  }
}

let refreshOperator: (() => Promise<string | null>) | undefined;
export function setOperatorRefresh(refresh: typeof refreshOperator) { refreshOperator = refresh; }

async function send<T>(path: string, method: string, token?: string, body?: object, retry = true): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' });
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (body) headers.set('Content-Type', 'application/json');
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  } catch {
    throw new ApiError(0, 'Check your connection and try again.');
  }
  if (response.status === 401 && retry && token && path.startsWith('operator/') && refreshOperator) {
    const refreshed = await refreshOperator();
    if (refreshed) return send<T>(path, method, refreshed, body, false);
  }
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new ApiError(response.status, response.status === 429 ? 'Too many requests. Wait a moment and try again.' : error.error ?? 'Could not reach FrostTurn. Try again.', error.code, error.requestId ?? response.headers.get('x-amzn-requestid') ?? undefined);
  }
  return response.json() as Promise<T>;
}

export const api = {
  config: () => send<{ auth: OperatorAuthConfig | null }>('config', 'GET'),
  grower: (token: string) => send<GrowerView>('grower', 'GET', token),
};

export type WorkspaceProfile = { version: number; workspace: OperatorWorkspace };

export function operatorApi(token: string, date: string) {
  const url = (operation: string) => `operator/${operation}?date=${encodeURIComponent(date)}`;
  return {
    plan: () => send<{ plan: PlanView | null }>(url('plan'), 'GET', token),
    dates: () => send<{ dates: string[] }>('operator/dates', 'GET', token),
    create: (settings: PlanSettings, useStarterPlots: boolean) => send<{ plan: PlanView }>(url('plan'), 'PUT', token, { ...settings, useStarterPlots }),
    update: (version: number, command: Command) => send<{ plan: PlanView }>(url('plan'), 'PATCH', token, { version, command }),
    share: (plotId: string) => send<{ token: string }>(url('share'), 'POST', token, { plotId }),
    profile: () => send<{ profile: WorkspaceProfile | null }>('operator/profile', 'GET', token),
    saveProfile: (workspace: OperatorWorkspace, version: number) => send<{ profile: WorkspaceProfile }>('operator/profile', 'PUT', token, { workspace, version }),
  };
}
