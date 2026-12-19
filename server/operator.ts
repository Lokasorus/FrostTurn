import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { applyCommand, emptyPlan, viewPlan } from '../src/domain/plan.ts';
import { REQUEST_LIMIT, todayInIndia, type PlanView } from '../src/domain/model.ts';
import { commandSchema, operatorDate, planSettingsSchema, workspaceSchema } from '../src/domain/validation.ts';
import { addDays, directoryEdit, directoryInput, entityId, FIRST_PUMP_ID, pumpEdit, type AuditEntry, type DirectoryPlot, type Pump } from '../src/domain/workspace.ts';
import type { DirectoryRecord, IndexKey, PendingWrite, PlanRecord, Repository } from './repository';
import type { createLinks } from './links.ts';
import type { createWorkflow } from './workflow.ts';
import { AwsSmsDltAdapter, WhatsAppLinkAdapter } from './notifications.ts';
import { traceSync } from './telemetry.ts';

const updateSchema = z.object({ version: z.number().int().positive(), command: commandSchema });
const profileSchema = z.object({ version: z.number().int().nonnegative(), workspace: workspaceSchema });
const planCreateSchema = planSettingsSchema.and(z.object({ useStarterPlots: z.boolean().optional(), copyPrevious: z.boolean().optional() }));
const pageKeySchema = z.object({ pk: z.string().max(220), operator: z.string().max(160), scheduledDate: z.string().max(220) });

export function hash(value: string) { return createHash('sha256').update(value).digest('hex'); }
const normalized = (value: string) => value.normalize('NFKC').trim().toLowerCase();
const directoryId = (name: string) => hash(normalized(name)).slice(0, 36);
export const planKey = (operator: string, pump: string, date: string) => pump === FIRST_PUMP_ID ? `${operator}#${date}` : `${operator}#PUMP#${pump}#${date}`;
export const dateGroup = (operator: string, pump: string) => pump === FIRST_PUMP_ID ? operator : `${operator}#PUMP#${pump}`;
const plotKey = (plot: { directoryId?: string; name: string }) => plot.directoryId ?? normalized(plot.name);

export function scheduleSummary(plan: PlanView) {
  return { requests: plan.plots.length, onTime: plan.optimized.bookings.length, outages: plan.outages.length, completed: plan.completed.length, status: plan.status ?? 'PUBLISHED' };
}

function parseCursor(encoded: string | null, group: string, prefix: string): IndexKey | undefined {
  if (!encoded) return undefined;
  if (encoded.length > 1000) throw new Error('Invalid cursor');
  const cursor = pageKeySchema.parse(JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')));
  if (cursor.operator !== group || !cursor.pk.startsWith(group) || !cursor.scheduledDate.startsWith(prefix)) throw new Error('Invalid cursor');
  return cursor;
}

export function publishedPlan(record: PlanRecord) { return record.publishing ? record.published : record.plan; }
function operatorPlan(record: PlanRecord): PlanView {
  return record.publishing ? record.plan : { ...record.plan, status: 'PUBLISHED', publishedVersion: record.plan.version };
}

export async function operatorRoute(
  repository: Repository, request: Request, operatorId: string,
  reply: (status: number, body: object, headers?: HeadersInit) => Response,
  fail: (status: number, message: string, code?: string) => Response,
  readBody: () => Promise<unknown>,
  links: ReturnType<typeof createLinks>,
  workflow: ReturnType<typeof createWorkflow>,
) {
  const { pathname, searchParams } = new URL(request.url);
  const path = pathname.replace('/api/operator/', '');
  const { method } = request;
  const operator = `OPERATOR#${hash(operatorId)}`;
  const profile = method !== 'GET' ? await repository.get(`${operator}#PROFILE`) : null;
  const actor = profile?.kind === 'profile' ? profile.workspace.profile.displayName : 'Operator';
  const now = new Date().toISOString();
  const profileKey = `${operator}#PROFILE`;
  const stamp = searchParams.get('pumpId') ?? searchParams.get('pump') ?? FIRST_PUMP_ID;
  if (!entityId.safeParse(stamp).success) return fail(400, 'Choose a valid pump.');
  const pumpKey = `${operator}#PUMPS#${stamp}`;
  const planHeaders = (plan: PlanView) => ({ ETag: `"${plan.version}"` });
  const rawRequest = method === 'GET' ? undefined : request.clone();
  const body = rawRequest ? await readBody() : undefined;
  const idempotency = request.headers.get('idempotency-key');
  if (idempotency && !/^[a-zA-Z0-9_-]{8,128}$/.test(idempotency)) return fail(400, 'Send a valid Idempotency-Key.');
  const operationKey = idempotency ? `${operator}#OP#${hash(idempotency)}` : undefined;
  const operationHash = idempotency ? hash(`${method}\n${pathname}\n${searchParams.toString()}\n${await rawRequest?.text()}`) : '';

  async function replay() {
    if (!operationKey) return undefined;
    const existing = await repository.get(operationKey);
    if (existing?.kind !== 'operation') return undefined;
    if (existing.hash !== operationHash) return fail(422, 'This idempotency key has already been used for different data.', 'IDEMPOTENCY_MISMATCH');
    return path === 'share' ? links.fromReceipt(existing.response, existing.status, reply, fail, true)
      : reply(existing.status, existing.response, { 'Idempotency-Replayed': 'true' });
  }
  if (method !== 'GET') {
    const previous = await replay();
    if (previous) return previous;
  }

  const commit: Commit = async (writes, action, target, before, after, status, response, cacheResponse = true, headers) => {
    const auditGroup = `${operator}#AUDIT`;
    const id = randomUUID();
    const order = `${now}#${id}`;
    const entry = { id, action, target, at: now, actor, before, after };
    const audit: PendingWrite = { key: `${auditGroup}#${order}`, record: { kind: 'audit', group: auditGroup, order, entry } };
    const operation: PendingWrite[] = operationKey && cacheResponse ? [{
      key: operationKey, record: { kind: 'operation', status, response, hash: operationHash, expiresAt: Math.floor(Date.now() / 1000) + 86400 },
    }] : [];
    const revision = writes.some(({ record }) => record.kind === 'workflow') || !writes.some(({ record }) => ['plan', 'pump', 'link'].includes(record.kind))
      ? [] : [await workflow.revisionWrite(operator, stamp)];
    const succeeded = await repository.commit([...writes, ...revision, audit, ...operation]);
    return succeeded ? reply(status, response, headers) : await replay();
  };

  const inbox = await workflow.operator(path, operator, stamp, new URL(request.url), method, body, commit, reply, fail);
  if (inbox) return inbox;

  async function getPump() {
    const record = await repository.get(pumpKey);
    if (record?.kind === 'pump') return record.pump;
    if (stamp !== FIRST_PUMP_ID) return null;
    const profile = await repository.get(profileKey);
    return profile?.kind === 'profile' ? { id: stamp, version: 0, archived: false, settings: profile.workspace.pump } : null;
  }

  async function list(group: string, prefix: string, reverse = false) {
    let cursor: IndexKey | undefined;
    try { cursor = parseCursor(searchParams.get('cursor'), group, prefix); }
    catch { return null; }
    const { records, next } = await repository.indexed(group, prefix, cursor, reverse);
    return { records, cursor: next ? Buffer.from(JSON.stringify(next)).toString('base64url') : null };
  }

  if (path === 'profile') {
    if (method === 'GET') {
      const record = await repository.get(profileKey);
      return reply(200, { profile: record?.kind === 'profile' ? { version: record.version, workspace: record.workspace } : null });
    }
    if (method !== 'PUT') return fail(405, 'Use GET or PUT to manage the operator profile.', 'METHOD_NOT_ALLOWED');
    const payload = profileSchema.safeParse(body);
    if (!payload.success) return fail(400, payload.error.issues[0]?.message ?? 'Enter valid workspace details.');
    const { version, workspace } = payload.data;
    const next = { kind: 'profile' as const, version: version + 1, workspace };
    const directoryGroup = `${operator}#DIRECTORY`;
    const starters: PendingWrite[] = version ? [] : workspace.plots.map((entry) => {
      const id = directoryId(entry.name);
      const plot = { id, name: entry.name, crop: entry.crop, minutes: entry.minutes, version: 1, grower: '', phone: '', language: workspace.profile.language, notes: '', archived: false };
      return { key: `${directoryGroup}#${id}`, record: { kind: 'directory', version: 1, group: directoryGroup, order: `${normalized(entry.name)}#${id}`, plot } };
    });
    return await commit([{ key: profileKey, version: version || undefined, record: next }, ...starters], 'PROFILE_SAVED', 'workspace',
      { version }, { version: next.version }, version ? 200 : 201, { profile: { version: next.version, workspace } })
      ?? fail(409, 'Your profile changed in another tab. Reload it before making changes.');
  }

  if (path === 'pumps') {
    const group = `${operator}#PUMPS`;
    if (method === 'GET') {
      const page = await list(group, '');
      if (!page) return fail(400, 'This page cursor has expired or is invalid.');
      const pumps = page.records.flatMap((record) => record.kind === 'pump' ? [record.pump] : []);
      if (!searchParams.has('cursor') && !pumps.some((pump) => pump.id === FIRST_PUMP_ID)) {
        const first = await repository.get(`${group}#${FIRST_PUMP_ID}`);
        const profile = await repository.get(profileKey);
        if (first?.kind === 'pump') pumps.unshift(first.pump);
        else if (profile?.kind === 'profile') pumps.unshift({ id: FIRST_PUMP_ID, version: 0, archived: false, settings: profile.workspace.pump });
      }
      return reply(200, { pumps, cursor: page.cursor });
    }
    let pump: Pump;
    let existingVersion: number | undefined;
    if (method === 'POST') {
      const parsed = planSettingsSchema.safeParse(body);
      if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? 'Enter valid pump details.');
      pump = { id: randomUUID(), version: 1, archived: false, settings: parsed.data };
    } else if (method === 'PATCH') {
      const parsed = pumpEdit.safeParse(body);
      if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? 'Enter valid pump details.');
      const existing = await getPump();
      if (!existing) return fail(404, 'This pump is unavailable.');
      if (existing.version !== parsed.data.version) return fail(409, 'The pump changed. Reload its settings.');
      existingVersion = existing.version || undefined;
      pump = { id: stamp, version: existing.version + 1, settings: parsed.data.settings, archived: parsed.data.archived };
    } else return fail(405, 'This pump action is unavailable.', 'METHOD_NOT_ALLOWED');
    return await commit([{
      key: `${group}#${pump.id}`, version: existingVersion,
      record: { kind: 'pump', group, order: pump.id, version: pump.version, pump },
    }], 'PUMP_SAVED', pump.id, { version: existingVersion ?? 0 }, { version: pump.version, archived: pump.archived }, method === 'POST' ? 201 : 200, { pump })
      ?? fail(409, 'The pump changed. Reload its settings.');
  }

  if (path === 'directory' || path === 'directory-import') {
    const group = `${operator}#DIRECTORY`;
    if (method === 'GET' && path === 'directory') {
      const page = await list(group, normalized(searchParams.get('q') ?? '').slice(0, 42));
      if (!page) return fail(400, 'This page cursor has expired or is invalid.');
      return reply(200, { plots: page.records.flatMap((record) => record.kind === 'directory' ? [record.plot] : []), cursor: page.cursor });
    }
    if (method === 'POST') {
      const submitted = (path === 'directory-import' ? z.array(directoryInput).min(1).max(14) : directoryInput.transform((plot) => [plot])).safeParse(body);
      if (!submitted.success) return fail(400, submitted.error.issues[0]?.message ?? 'Enter valid plot details.');
      const seen = new Set<string>();
      const writes: PendingWrite[] = [];
      const plots: DirectoryPlot[] = [];
      for (const input of submitted.data) {
        const label = normalized(input.name);
        const id = directoryId(input.name);
        if (seen.has(id)) return fail(422, 'The import includes duplicate plot labels.', 'DUPLICATE_PLOT');
        seen.add(id);
        const plot: DirectoryPlot = { ...input, id, version: 1, archived: false };
        const record: DirectoryRecord = { kind: 'directory', group, order: `${label}#${id}`, plot, version: 1 };
        plots.push(plot);
        writes.push({ key: `${group}#${id}`, record });
      }
      return await commit(writes, path === 'directory' ? 'DIRECTORY_PLOT_SAVED' : 'DIRECTORY_IMPORTED', plots.length === 1 ? plots[0].id : 'directory',
        {}, { count: plots.length }, 201, { plots }) ?? fail(409, 'A plot with that label already exists. Review the import.');
    }
    if (method === 'PATCH' && path === 'directory') {
      const id = entityId.safeParse(searchParams.get('plot'));
      const input = directoryEdit.safeParse(body);
      if (!id.success || !input.success) return fail(400, 'Choose a valid directory plot and settings.');
      const key = `${group}#${id.data}`;
      const current = await repository.get(key);
      if (current?.kind !== 'directory') return fail(404, 'This directory plot is unavailable.');
      if (current.version !== input.data.version) return fail(409, 'The directory plot changed. Reload it first.');
      const plot = { ...input.data.plot, id: id.data, version: current.version + 1, archived: input.data.archived };
      const label = normalized(plot.name);
      const previousLabel = normalized(current.plot.name);
      if (label !== previousLabel) {
        const found = await repository.indexed(group, `${label}#`);
        if (found.records.length || await repository.get(`${group}#${hash(label).slice(0, 36)}`)) return fail(409, 'A plot with that label already exists.');
      }
      const record: DirectoryRecord = { ...current, order: `${label}#${id.data}`, version: plot.version, plot };
      return await commit([{ key, version: current.version, record }], 'DIRECTORY_PLOT_SAVED', plot.id,
        { version: current.version, archived: current.plot.archived }, { version: plot.version, archived: plot.archived }, 200, { plot })
        ?? fail(409, 'The directory plot changed. Reload it first.');
    }
    return fail(405, 'This directory action is unavailable.', 'METHOD_NOT_ALLOWED');
  }

  if (path === 'audit' && method === 'GET') {
    const page = await list(`${operator}#AUDIT`, '', true);
    if (!page) return fail(400, 'This page cursor has expired or is invalid.');
    return reply(200, { entries: page.records.flatMap((record) => record.kind === 'audit' ? [record.entry] : []), cursor: page.cursor });
  }
  if (path === 'notifications' && method === 'GET') {
    const whatsapp = new WhatsAppLinkAdapter();
    const sms = new AwsSmsDltAdapter();
    return reply(200, { whatsapp: whatsapp.available, sms: sms.available, smsReason: sms.reason });
  }

  if (path === 'dates' && method === 'GET') return reply(200, { dates: await repository.upcomingDates(dateGroup(operator, stamp), todayInIndia()) });
  const date = operatorDate.safeParse(searchParams.get('date'));
  if (!date.success) return fail(400, 'Choose a valid schedule date.');
  const key = planKey(operator, stamp, date.data);
  const current = await repository.get(key);

  if (path === 'plan' && method === 'PUT') {
    if (current?.kind === 'plan') return reply(200, { plan: operatorPlan(current) }, planHeaders(current.plan));
    const input = planCreateSchema.safeParse(body);
    if (!input.success) return fail(400, input.error.issues[0]?.message ?? 'Enter valid pump details.');
    const savedPump = await getPump();
    if ((stamp !== FIRST_PUMP_ID && !savedPump) || savedPump?.archived) return fail(404, 'Choose an active pump.');
    const { useStarterPlots, copyPrevious, ...settings } = input.data;
    let next = emptyPlan(date.data, settings, stamp);
    if (useStarterPlots) {
      const profile = await repository.get(profileKey);
      if (profile?.kind !== 'profile') return fail(400, 'Save the workspace before adding starter plots.');
      for (const plot of profile.workspace.plots) next = applyCommand(next, { type: 'add', plot: { ...plot, directoryId: directoryId(plot.name) } }, randomUUID(), now);
    } else if (copyPrevious) {
      const [previousDate] = await repository.upcomingDates(dateGroup(operator, stamp), date.data, true);
      if (!previousDate) return fail(404, 'There is no earlier schedule for this pump.');
      const previous = await repository.get(planKey(operator, stamp, previousDate));
      if (previous?.kind !== 'plan') return fail(404, 'The previous schedule is unavailable.');
      const entries = await Promise.all(previous.plan.plots.map((plot) => plot.directoryId ? repository.get(`${operator}#DIRECTORY#${plot.directoryId}`) : null));
      for (const [index, previousPlot] of previous.plan.plots.entries()) {
        const directory = entries[index];
        if (previousPlot.directoryId && (directory?.kind !== 'directory' || directory.plot.archived)) continue;
        const { name, crop, minutes, deadline, directoryId } = previousPlot;
        const plot = { name, crop, minutes, deadline, ...(directoryId ? { directoryId } : {}) };
        next = applyCommand(next, { type: 'add', plot }, randomUUID(), now);
      }
    }
    const plan = traceSync('solver', () => viewPlan(next));
    const record: PlanRecord = { kind: 'plan', operator: dateGroup(operator, stamp), plan, publishing: true };
    return await commit([{ key, record }], 'PLAN_CREATED', `${stamp}/${date.data}`, {}, scheduleSummary(plan), 201, { plan }, true, planHeaders(plan))
      ?? fail(409, 'This schedule was created in another view. Reload this date.');
  }
  if (path === 'plan' && method === 'GET') {
    const plan = current?.kind === 'plan' ? operatorPlan(current) : null;
    return reply(200, { plan }, plan ? planHeaders(plan) : undefined);
  }
  if (current?.kind !== 'plan') return fail(404, 'Create a schedule for this date first.');

  if (path === 'fairness' && method === 'GET') {
    const days = Array.from({ length: 7 }, (_, index) => addDays(date.data, -index - 1));
    const records = await Promise.all(days.map((day) => repository.get(planKey(operator, stamp, day))));
    const history = records.map((record) => record?.kind === 'plan' && publishedPlan(record)).map((plan) => new Set(plan ? plan.plots.filter((plot) => plan.optimized.waiting.includes(plot.id)).map(plotKey) : []));
    return reply(200, {
      plots: current.plan.plots.map((plot) => ({ id: plot.id, missedYesterday: history[0].has(plotKey(plot)), missedLast7Days: history.filter((day) => day.has(plotKey(plot))).length })),
    });
  }

  if (path === 'plan' && method === 'PATCH') {
    const checked = updateSchema.safeParse(body);
    if (!checked.success) return fail(400, checked.error.issues[0]?.message ?? 'Enter a valid change.');
    const { command, version } = checked.data;
    if (command.type === 'reset') return fail(400, 'The sample cannot overwrite a saved schedule.');
    if (command.type === 'add' && current.plan.plots.length >= REQUEST_LIMIT) return fail(400, `A schedule can hold up to ${REQUEST_LIMIT} plots.`, 'REQUEST_LIMIT');
    if ((command.type === 'add' || command.type === 'edit') && command.plot.directoryId) {
      const directory = await repository.get(`${operator}#DIRECTORY#${command.plot.directoryId}`);
      if (directory?.kind !== 'directory' || directory.plot.archived) return fail(404, 'Choose an active directory plot.');
      if (current.plan.plots.some((plot) => plot.directoryId === command.plot.directoryId && (command.type !== 'edit' || plot.id !== command.id))) return fail(409, 'This directory plot is already in the schedule.', 'DUPLICATE_PLOT');
    }
    const conflict = async () => {
      const latest = await repository.get(key);
      const state = latest?.kind === 'plan' ? latest.plan : current.plan;
      return reply(409, { error: 'This schedule changed in another view.', code: 'VERSION_CONFLICT', currentVersion: state.version,
        currentSummary: scheduleSummary(state), updatedAt: state.activity[0]?.at ?? null, updatedBy: state.activity[0]?.by ?? actor }, planHeaders(state));
    };
    if (version !== current.plan.version || (request.headers.has('if-match') && request.headers.get('if-match') !== `"${version}"`)) return conflict();
    const base = operatorPlan(current);
    if (command.type === 'complete' && base.version !== base.publishedVersion) return fail(409, 'Publish the draft before confirming a turn.', 'PUBLISH_REQUIRED');
    const plan = traceSync('solver', () => viewPlan(applyCommand(base, command, randomUUID(), now)));
    plan.activity[0].by = actor;
    const publishing = command.type === 'publish' || command.type === 'publish-outage' || command.type === 'close-plan' || command.type === 'complete';
    if (publishing) plan.publishedVersion = plan.version;
    const snapshot = publishing ? plan : publishedPlan(current);
    const previous = publishing && command.type !== 'complete' ? publishedPlan(current) : undefined;
    const previousTurns = previous ? Object.fromEntries(previous.plots.map((plot) => {
      const booking = previous.optimized.bookings.find(({ plotId }) => plotId === plot.id);
      return [plot.id, booking ? { start: booking.start, end: booking.end } : null];
    })) : current.previousTurns;
    const record: PlanRecord = { ...current, plan, publishing: true, ...(snapshot ? { published: snapshot } : {}), ...(previousTurns ? { previousTurns } : {}) };
    const actions = { publish: 'PLAN_PUBLISHED', 'close-plan': 'PLAN_COMPLETED', add: 'REQUEST_ADDED', edit: 'REQUEST_UPDATED', remove: 'REQUEST_REMOVED', complete: 'TURN_COMPLETED', outage: 'OUTAGE_REPORTED', 'publish-outage': 'OUTAGE_REPORTED', 'edit-outage': 'OUTAGE_EXTENDED', 'resolve-outage': 'OUTAGE_RESOLVED', 'clear-outage': 'OUTAGE_CLEARED', settings: 'HOURS_CHANGED' } as const;
    const before = scheduleSummary(current.plan);
    const after = scheduleSummary(plan);
    const target = `${stamp}/${date.data}`;
    const currentOutage = 'id' in command ? current.plan.outages.find((entry) => entry.id === command.id) : undefined;
    const updatedOutage = 'outage' in command ? command.outage : command.type === 'resolve-outage' ? plan.outages.find((entry) => entry.id === command.id) : undefined;
    const outageDelta = (outage: typeof updatedOutage): AuditEntry['after'] => outage ? {
      outageStart: outage.start, outageEnd: outage.end, estimatedRestore: outage.expectedRestore ?? outage.end,
    } : {};
    return await commit([{ key, version, record }], actions[command.type], target,
      { ...before, ...outageDelta(currentOutage) },
      { ...after, ...outageDelta(updatedOutage) }, 200, { plan }, true, planHeaders(plan))
      ?? conflict();
  }

  if (path === 'share' && method === 'GET' && !searchParams.has('plot')) return links.list(current, key, reply);
  if (path === 'share' && (method === 'POST' || method === 'GET')) return links.manage(
    current, key, method === 'GET' ? { plotId: searchParams.get('plot') } : body, commit, reply, fail, method,
  );
  return fail(404, 'This operator action does not exist.');
}

export type Commit = (
  writes: PendingWrite[], action: string, target: string, before: AuditEntry['before'], after: AuditEntry['after'],
  status: number, response: object, cacheResponse?: boolean, headers?: HeadersInit,
) => Promise<Response | undefined>;
