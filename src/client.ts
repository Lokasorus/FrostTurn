import type { Command, GrowerView, OperatorAuthConfig, PlanSettings, PlanView } from './domain/model';
import type { OperatorWorkspace } from './domain/validation';
import { FIRST_PUMP_ID, type AuditEntry, type DirectoryInput, type DirectoryPlot, type Pump } from './domain/workspace';
import type { LinkInfo } from './ShareTools';
import type { InboxEntry, InboxPreview, IntakeDetails, RequestView } from './domain/workflow';
import type { SyncResponse } from './hooks/useLiveSync';

export class ApiError extends Error {
  constructor(public readonly status: number, message: string, public readonly code?: string, public readonly requestId?: string, public readonly details?: { currentVersion?: number; currentSummary?: { requests: number; onTime: number }; updatedAt?: string | null; updatedBy?: string }) {
    super(requestId && status >= 500 ? `${message} Reference: ${requestId}` : message);
  }
}

let refreshOperator: (() => Promise<string | null>) | undefined;
export function setOperatorRefresh(refresh: typeof refreshOperator) { refreshOperator = refresh; }

async function send<T>(path: string, method: string, token?: string, body?: object, retry = true, extra?: Headers): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' });
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (body) headers.set('Content-Type', 'application/json');
  if (extra) extra.forEach((value, name) => headers.set(name, value));
  else if (method !== 'GET' && path.startsWith('operator/')) headers.set('Idempotency-Key', crypto.randomUUID());
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  } catch {
    throw new ApiError(0, 'Check your connection and try again.');
  }
  if (response.status === 401 && retry && token && path.startsWith('operator/') && refreshOperator) {
    const refreshed = await refreshOperator();
    if (refreshed) {
      headers.delete('Authorization');
      return send<T>(path, method, refreshed, body, false, headers);
    }
  }
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new ApiError(response.status, response.status === 429 ? 'Too many requests. Wait a moment and try again.' : error.error ?? 'Could not reach FrostTurn. Try again.', error.code, error.requestId ?? response.headers.get('x-amzn-requestid') ?? undefined, error);
  }
  const result = await response.json() as T;
  if (path === 'grower' && typeof result === 'object' && result) {
    const cachedAt = response.headers.get('X-FrostTurn-Cached-At');
    if (cachedAt) Object.assign(result, { cachedAt });
  }
  return result;
}

export const api = {
  config: () => send<{ auth: OperatorAuthConfig | null }>('config', 'GET'),
  async grower(token: string) {
    for (let attempt = 0; ; attempt += 1) {
      try { return await send<GrowerView & { cachedAt?: string }>('grower', 'GET', token); }
      catch (failure) {
        if (!(failure instanceof ApiError) || ![0, 502, 503, 504].includes(failure.status) || failure.code === 'OFFLINE_NO_COPY' || attempt >= 2) throw failure;
        await new Promise((done) => window.setTimeout(done, (2 ** attempt) * 250 + Math.random() * 150));
      }
    }
  },
  audio: (token: string, language: 'en' | 'hi') => send<{ url: string; expiresAt: number }>(`grower/audio?lang=${language}`, 'GET', token),
};

const pollQuery = (since: number | null) => since === null ? '' : `?sinceRevision=${since}`;
export type LiveTicket = GrowerView & { confirmedAt?: string; currentRequest?: RequestView };
export const growerWorkflow = {
  intake: (code: string, date: string) => send<IntakeDetails>(`intake?date=${encodeURIComponent(date)}`, 'GET', code),
  submit: (code: string, body: object, key: string) => send<{ receipt: string }>('intake', 'POST', code, body, true, new Headers({ 'Idempotency-Key': key })),
  receipt: (token: string, since: number | null) => send<SyncResponse<{ request: RequestView }>>(`request-status${pollQuery(since)}`, 'GET', token),
  withdraw: (token: string) => send<{ request: RequestView }>('request-status', 'POST', token, {}),
  ticket: (token: string, since: number | null) => send<SyncResponse<{ ticket: LiveTicket }>>(`grower/poll${pollQuery(since)}`, 'GET', token),
  action: (token: string, body: object) => send<{ request?: RequestView; confirmedAt?: string }>('grower/action', 'POST', token, body, true, new Headers({ 'Idempotency-Key': crypto.randomUUID() })),
};

export type WorkspaceProfile = { version: number; workspace: OperatorWorkspace };

export function operatorApi(token: string, date: string, pump = FIRST_PUMP_ID) {
  const url = (operation: string) => `operator/${operation}?${new URLSearchParams({ date, pump })}`;
  const options = (entries: Record<string, string>) => new URLSearchParams(entries);
  return {
    plan: () => send<{ plan: PlanView | null }>(url('plan'), 'GET', token),
    dates: () => send<{ dates: string[] }>(url('dates'), 'GET', token),
    create: (settings: PlanSettings, useStarterPlots: boolean, copyPrevious = false) => send<{ plan: PlanView }>(url('plan'), 'PUT', token, { ...settings, useStarterPlots, copyPrevious }),
    update: (version: number, command: Command) => send<{ plan: PlanView }>(url('plan'), 'PATCH', token, { version, command }, true,
      new Headers({ 'If-Match': `"${version}"`, 'Idempotency-Key': crypto.randomUUID() })),
    share: (plotId: string, action: 'issue' | 'reveal' | 'rotate' | 'revoke' = 'issue') =>
      send<{ token?: string; expiresAt?: number; active?: boolean }>(url('share'), 'POST', token, { plotId, action }),
    linkInfo: (plotId: string) => send<LinkInfo>(`${url('share')}&${options({ plot: plotId })}`, 'GET', token),
    linkStates: () => send<{ states: Record<string, LinkInfo['state']> }>(url('share'), 'GET', token),
    profile: () => send<{ profile: WorkspaceProfile | null }>('operator/profile', 'GET', token),
    saveProfile: (workspace: OperatorWorkspace, version: number) => send<{ profile: WorkspaceProfile }>('operator/profile', 'PUT', token, { workspace, version }),
    pumps: (cursor = '') => send<{ pumps: Pump[]; cursor: string | null }>(`operator/pumps${cursor ? `?${options({ cursor })}` : ''}`, 'GET', token),
    addPump: (settings: PlanSettings) => send<{ pump: Pump }>('operator/pumps', 'POST', token, settings),
    savePump: (updated: Pump) => send<{ pump: Pump }>(`operator/pumps?${options({ pump: updated.id })}`, 'PATCH', token, updated),
    directory: (q = '', cursor?: string) => send<{ plots: DirectoryPlot[]; cursor: string | null }>(`operator/directory?${options(cursor ? { q, cursor } : { q })}`, 'GET', token),
    addDirectoryPlot: (plot: DirectoryInput) => send<{ plots: DirectoryPlot[] }>('operator/directory', 'POST', token, plot),
    updateDirectoryPlot: (id: string, version: number, plot: DirectoryInput, archived: boolean) =>
      send<{ plot: DirectoryPlot }>(`operator/directory?${options({ plot: id })}`, 'PATCH', token, { version, plot, archived }),
    importDirectory: (plots: DirectoryInput[]) => send<{ plots: DirectoryPlot[] }>('operator/directory-import', 'POST', token, plots),
    fairness: () => send<{ plots: Array<{ id: string; missedYesterday: boolean; missedLast7Days: number }> }>(url('fairness'), 'GET', token),
    audit: (cursor?: string) => send<{ entries: AuditEntry[]; cursor: string | null }>(`operator/audit${cursor ? `?${options({ cursor })}` : ''}`, 'GET', token),
    notifications: () => send<{ whatsapp: boolean; sms: boolean; smsReason: string }>('operator/notifications', 'GET', token),
    intake: () => send<{ enabled: boolean; code?: string }>(url('intake'), 'GET', token),
    intakeAction: (action: 'enable' | 'disable' | 'rotate') => send<{ enabled: boolean }>(url('intake'), 'POST', token, { action }),
    sync: (since: number | null) => send<SyncResponse<{ count: number; confirmations: string[]; plan: PlanView | null }>>(`${url('sync')}${since !== null ? `&sinceRevision=${since}` : ''}`, 'GET', token),
    inbox: (status: 'pending' | 'all') => send<{ items: InboxEntry[] }>(`${url('inbox')}&status=${status}`, 'GET', token),
    inboxDecision: (body: object) => send<InboxPreview & { request?: RequestView }>(url('inbox'), 'POST', token, body),
  };
}
