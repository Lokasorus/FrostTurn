import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { applyCommand, emptyPlan, PlanError, viewPlan } from '../src/domain/plan.ts';
import { DEFAULT_SETTINGS, REQUEST_LIMIT, todayInIndia, type Booking, type PlanView } from '../src/domain/model.ts';
import { overlaps } from '../src/domain/schedule.ts';
import { operatorDate } from '../src/domain/validation.ts';
import { addDays, FIRST_PUMP_ID, type DirectoryPlot } from '../src/domain/workspace.ts';
import { growerAction, intakeRequest, operatorDecision, type InboxEntry, type InboxPreview, type RequestStatus, type RequestView } from '../src/domain/workflow.ts';
import { dateGroup, hash, planKey, publishedPlan, type Commit } from './operator.ts';
import type { createLinks } from './links.ts';
import type { LinkSealer } from './link-crypto.ts';
import type { InboxRecord, PendingWrite, PlanRecord, Repository, TicketActions, WorkflowRecord } from './repository.ts';

export type Reply = (status: number, body: object, headers?: HeadersInit) => Response;
type Fail = (status: number, message: string, code?: string) => Response;
const codes = /^[A-Za-z0-9_-]{43}$/;
const keys = /^[A-Za-z0-9_-]{8,128}$/;
const closedMessage = 'This link has expired or been replaced. Ask your pump operator for a new link.';
const epoch = (date: string, days: number) => Date.parse(`${addDays(date, days)}T00:00:00+05:30`) / 1000;
const timeIst = (date: Date) => new Date(date.valueOf() + 330 * 60_000).toISOString().replace('Z', '+05:30');
const group = (scope: string, pump: string) => `${scope}#INBOX#${pump}`;
const stateKey = (scope: string, pump: string) => `${group(scope, pump)}#STATE`;
const ticketKey = (key: string, plotId: string) => `TICKET#${hash(`${key}#${plotId}`)}`;
const keyFor = (scope: string, pump: string, id: string) => `${group(scope, pump)}#ITEM#${id}`;
const noChange = (url: URL, revision: number) => url.searchParams.get('sinceRevision') === String(revision);

export function createWorkflow(repository: Repository, links: ReturnType<typeof createLinks>, sealer?: LinkSealer) {
  async function state(scope: string, pump: string) {
    const record = await repository.get(stateKey(scope, pump));
    return record?.kind === 'workflow' ? record : undefined;
  }
  function stateWrite(scope: string, pump: string, previous?: WorkflowRecord, date?: string, delta = 0, id?: string): PendingWrite {
    const minDay = addDays(todayInIndia(), -3);
    const pending = Object.fromEntries(Object.entries(previous?.pending ?? {}).filter(([day, count]) => count > 0 && day >= minDay));
    const pendingIds = Object.fromEntries(Object.entries(previous?.pendingIds ?? {}).filter(([day, ids]) => ids.length > 0 && day >= minDay));
    if (date && delta) pending[date] = Math.max(0, (pending[date] ?? 0) + delta);
    if (date && id && delta) pendingIds[date] = delta > 0 ? [...(pendingIds[date] ?? []), id] : (pendingIds[date] ?? []).filter((item) => item !== id);
    return { key: stateKey(scope, pump), version: previous?.version, record: { kind: 'workflow', ...previous, version: (previous?.version ?? 0) + 1, pending, pendingIds } };
  }
  async function revisionWrite(scope: string, pump: string) { return stateWrite(scope, pump, await state(scope, pump)); }
  async function pumpFor(scope: string, pump: string) {
    const stored = await repository.get(`${scope}#PUMPS#${pump}`);
    if (stored?.kind === 'pump') return stored.pump;
    if (pump !== FIRST_PUMP_ID) return null;
    const profile = await repository.get(`${scope}#PROFILE`);
    return profile?.kind === 'profile' ? { ...profile.workspace.pump, settings: profile.workspace.pump, archived: false } : null;
  }
  function item(scope: string, pump: string, entry: InboxEntry): [string, InboxRecord] {
    return [keyFor(scope, pump, entry.id), { kind: 'inbox', version: 1, group: group(scope, pump),
      order: `${entry.date}#${entry.status}#${entry.submittedAtIst}#${entry.id}`, entry, expiresAt: epoch(entry.date, 3) }];
  }
  function audit(scope: string, action: string, target: string): PendingWrite {
    const auditGroup = `${scope}#AUDIT`;
    const id = randomUUID();
    const at = new Date().toISOString();
    const order = `${at}#${id}`;
    return { key: `${auditGroup}#${order}`, record: { kind: 'audit', group: auditGroup, order,
      entry: { id, action, target, at, actor: 'Grower', before: {}, after: {} } } };
  }
  function entry(kind: InboxEntry['kind'], date: string, status: RequestStatus = 'PENDING'): InboxEntry {
    const id = randomUUID();
    return { id, requestRef: id.slice(0, 8).toUpperCase(), status, kind, date, submittedAtIst: timeIst(new Date()) };
  }
  function view(record: InboxRecord): RequestView {
    const { requestRef, status, kind, date, submittedAtIst, note, movedTo, updatedAt } = record.entry;
    return { requestRef, status, kind, date, submittedAtIst, ...(note ? { note } : {}), ...(movedTo ? { movedTo } : {}), ...(updatedAt ? { updatedAt } : {}) };
  }
  function updateItem(record: InboxRecord, status: RequestStatus, note?: string) {
    const { date, submittedAtIst, id } = record.entry;
    return { ...record, version: record.version + 1, order: `${date}#${status}#${submittedAtIst}#${id}`, entry: { ...record.entry, status, updatedAt: timeIst(new Date()), ...(note ? { note } : {}) } };
  }
  async function readIntake(code: string) {
    if (!codes.test(code)) return null;
    const digest = hash(code);
    const lookup = await repository.get(`INTAKE#${digest}`);
    if (lookup?.kind !== 'intake') return null;
    const [current, pump] = await Promise.all([state(lookup.scope, lookup.pump), pumpFor(lookup.scope, lookup.pump)]);
    if (!current?.intake?.enabled || digest !== current.intake.hash || !pump || pump.archived) return null;
    return { scope: lookup.scope, pump: lookup.pump, current, defaults: pump.settings };
  }
  async function publicIntake(code: string, request: Request, reply: Reply, fail: Fail, readBody: () => Promise<unknown>) {
    const access = await readIntake(code);
    if (!access) return fail(404, closedMessage);
    const { scope, pump, current, defaults } = access;
    const today = todayInIndia();
    if (request.method === 'GET') {
      const day = operatorDate.safeParse(new URL(request.url).searchParams.get('date'));
      const record = await repository.get(planKey(scope, pump, day.success ? day.data : today));
      const plan = record?.kind === 'plan' ? publishedPlan(record) : undefined;
      const { start, end } = plan?.settings ?? defaults;
      return reply(200, { pump: defaults.pump, hours: { start, end }, outage: Boolean(plan?.outages.some((outage) => !outage.resolved)) });
    }
    if (request.method !== 'POST') return fail(405, 'Use GET or POST.', 'METHOD_NOT_ALLOWED');
    const parsed = intakeRequest.safeParse(await readBody());
    if (!parsed.success || parsed.data.website) return fail(400, 'Check the request fields.', 'INVALID_REQUEST');
    const { website: _ignored, ...details } = parsed.data;
    const idempotency = request.headers.get('Idempotency-Key') ?? '';
    if (!keys.test(idempotency)) return fail(400, 'Save this request before sending it.', 'IDEMPOTENCY_REQUIRED');
    if (!sealer) return fail(503, 'Request receipt encryption is unavailable.');
    const operation = `${group(scope, pump)}#OP#${hash(idempotency)}`;
    const digest = hash(JSON.stringify(details));
    const replay = async () => {
      const prior = await repository.get(operation);
      if (prior?.kind !== 'operation') return undefined;
      if (prior.hash !== digest) return fail(422, 'This request key was already used.', 'IDEMPOTENCY_MISMATCH');
      const receipt = await repository.get((prior.response as { requestKey: string }).requestKey);
      if (!receipt || receipt.kind !== 'inbox' || !receipt.receipt) return fail(404, closedMessage);
      return reply(201, { receipt: await sealer.reveal(receipt.receipt.sealed, receipt.receipt.hash) });
    };
    const prior = await replay();
    if (prior) return prior;
    if (details.date < today || details.date > addDays(today, 14)) return fail(400, 'Choose a date in the next 14 days.', 'DATE_RANGE');
    const dayPlan = await repository.get(planKey(scope, pump, details.date));
    const hours = dayPlan?.kind === 'plan' ? dayPlan.plan.settings ?? defaults : defaults;
    if (dayPlan?.kind === 'plan' && dayPlan.plan.status === 'COMPLETED') return fail(409, 'This schedule is closed.', 'SCHEDULE_CLOSED');
    if (details.deadline > hours.end || details.deadline - details.minutes < hours.start) return fail(400, 'The requested duration must finish within pump hours.', 'HOURS');
    if ((current.pending[details.date] ?? 0) >= 25) return fail(409, 'This pump already has 25 pending requests for that date.', 'QUEUE_FULL');
    const [requestKey, next] = item(scope, pump, { ...entry('TURN_REQUEST', details.date), details });
    const token = randomBytes(32).toString('base64url');
    const tokenHash = hash(token);
    next.receipt = { hash: tokenHash, sealed: await sealer.seal(token, tokenHash) };
    const committed = await repository.commit([
      stateWrite(scope, pump, current, details.date, 1, next.entry.id),
      { key: requestKey, record: next },
      { key: `RECEIPT#${tokenHash}`, record: { kind: 'receipt', requestKey, expiresAt: next.expiresAt } },
      { key: operation, record: { kind: 'operation', hash: digest, status: 201, response: { requestKey }, expiresAt: next.expiresAt } },
      audit(scope, 'TURN_REQUEST_RECEIVED', next.entry.id),
    ]);
    return committed ? reply(201, { receipt: token }) : await replay() ?? fail(409, 'The pump queue changed. Try again.', 'QUEUE_CHANGED');
  }
  async function receipt(token: string, request: Request, reply: Reply, fail: Fail) {
    const lookup = codes.test(token) ? await repository.get(`RECEIPT#${hash(token)}`) : null;
    const record = lookup?.kind === 'receipt' ? await repository.get(lookup.requestKey) : null;
    if (!record || record.kind !== 'inbox' || lookup?.kind !== 'receipt') return fail(404, closedMessage);
    if (request.method === 'GET') {
      if (noChange(new URL(request.url), record.version)) return reply(200, { changed: false, revision: record.version });
      const token = record.link ? await links.openReference(record.link) : undefined;
      return reply(200, { changed: true, revision: record.version, request: { ...view(record), ...(token ? { ticket: `/g/${token}` } : {}) } });
    }
    if (request.method !== 'POST') return fail(405, 'Use GET or POST.', 'METHOD_NOT_ALLOWED');
    if (record.entry.status === 'WITHDRAWN') return reply(200, { request: view(record) });
    if (record.entry.status !== 'PENDING') return fail(409, 'The operator already reviewed this request.', 'REQUEST_REVIEWED');
    const match = /^(OPERATOR#[a-f0-9]{64})#INBOX#([a-z0-9-]+)$/.exec(record.group);
    if (!match) return fail(404, closedMessage);
    const [, scope, pump] = match;
    const current = await state(scope, pump);
    const next = updateItem(record, 'WITHDRAWN');
    const committed = await repository.commit([{ key: lookup.requestKey, version: record.version, record: next },
      stateWrite(scope, pump, current, record.entry.date, -1, record.entry.id), audit(scope, 'TURN_REQUEST_WITHDRAWN', record.entry.id)]);
    return committed ? reply(200, { request: view(next) }) : fail(409, 'The request changed. Refresh its status.', 'QUEUE_CHANGED');
  }
  async function ticket(token: string, request: Request, reply: Reply, fail: Fail, readBody: () => Promise<unknown>) {
    const access = await links.resolve(token);
    if (!access) return fail(404, closedMessage);
    const scope = access.share.planKey.match(/^OPERATOR#[a-f0-9]{64}/)?.[0];
    const pump = access.plan.pumpId ?? FIRST_PUMP_ID;
    const date = access.plan.date;
    const key = ticketKey(access.share.planKey, access.plot.id);
    const [current, actions] = await Promise.all([scope ? state(scope, pump) : undefined, repository.get(key)]);
    const revision = current?.version ?? 0;
    const details = actions?.kind === 'ticket-actions' ? actions : undefined;
    const old = details?.latest ? await repository.get(details.latest) : null;
    if (request.method === 'GET') {
      if (noChange(new URL(request.url), revision)) return reply(200, { changed: false, revision });
      const grower = await links.read(token);
      if (!grower) return fail(404, closedMessage);
      return reply(200, { changed: true, revision, ticket: { ...grower, deferredTo: access.plot.deferredTo,
        confirmedAt: details?.slot && details.slot.start === grower.booking?.start && details.slot.end === grower.booking?.end ? details.confirmedAt : undefined,
        currentRequest: old?.kind === 'inbox' ? view(old) : undefined } });
    }
    if (request.method !== 'POST') return fail(405, 'Use GET or POST.', 'METHOD_NOT_ALLOWED');
    if (!scope || !date) return fail(409, 'This legacy ticket cannot accept requests.', 'LEGACY_TICKET');
    const parsed = growerAction.safeParse(await readBody());
    if (!parsed.success) return fail(400, 'Check the request fields.', 'INVALID_REQUEST');
    const command = parsed.data;
    const guard: PendingWrite = access.link?.kind === 'link'
      ? { key: access.pointerKey, record: access.link, version: access.link.version, checkOnly: true }
      : { key: access.pointerKey, record: access.share, checkOnly: true };
    const idempotency = request.headers.get('Idempotency-Key') ?? '';
    const operation = keys.test(idempotency) ? `${key}#OP#${hash(idempotency)}` : '';
    const digest = hash(JSON.stringify(command));
    const replay = async () => {
      const previous = operation ? await repository.get(operation) : undefined;
      if (previous?.kind !== 'operation') return undefined;
      return previous.hash === digest ? reply(previous.status, previous.response) : fail(422, 'This request key was already used.', 'IDEMPOTENCY_MISMATCH');
    };
    const previous = await replay();
    if (previous) return previous;
    async function commit(writes: PendingWrite[], response: object, status = 200) {
      const dedupe: PendingWrite[] = operation ? [{ key: operation, record: { kind: 'operation', hash: digest, status, response, expiresAt: access!.share.expiresAt } }] : [];
      return await repository.commit([guard, ...writes, ...dedupe]) ? reply(status, response)
        : await replay() ?? fail(409, 'The ticket changed. Refresh and try again.', 'QUEUE_CHANGED');
    }
    if (command.action === 'WITHDRAW') {
      if (old?.kind === 'inbox' && old.entry.status === 'WITHDRAWN') return reply(200, { request: view(old) });
      if (old?.kind !== 'inbox' || old.entry.status !== 'PENDING' || !details?.latest) return fail(409, 'The operator already reviewed this request.', 'REQUEST_REVIEWED');
      const next = updateItem(old, 'WITHDRAWN');
      return commit([{ key: details.latest, version: old.version, record: next }, stateWrite(scope, pump, current, date, -1, old.entry.id),
        audit(scope, 'GROWER_ACTION_WITHDRAWN', old.entry.id)], { request: view(next) });
    }
    const confirmed = command.action === 'ACKNOWLEDGE';
    const slot = access.plan.optimized.bookings.find(({ plotId }) => plotId === access.plot.id);
    if (confirmed && !slot) return fail(409, 'There is no turn to confirm.', 'NO_TURN');
    if (confirmed && details?.slot && details.slot.start === slot?.start && details.slot.end === slot?.end) return reply(200, { confirmedAt: details.confirmedAt });
    if (!confirmed && old?.kind === 'inbox' && old.entry.status === 'PENDING') return fail(409, 'You already have a request in review.', 'ALREADY_PENDING');
    if (!confirmed && (current?.pending[date] ?? 0) >= 25) return fail(409, 'This pump has 25 pending requests for the date.', 'QUEUE_FULL');
    const value: InboxEntry = { ...entry(command.action, date, confirmed ? 'APPROVED' : 'PENDING'), plotId: access.plot.id,
      ...('note' in command ? { message: command.note } : {}), ...('start' in command ? { preferred: { start: command.start, end: command.end } } : {}) };
    const [recordKey, record] = item(scope, pump, value);
    const next: TicketActions = { kind: 'ticket-actions', ...details, version: (details?.version ?? 0) + 1, expiresAt: epoch(date, 3) };
    if (confirmed && slot) { next.confirmedAt = value.submittedAtIst; next.slot = { start: slot.start, end: slot.end }; }
    else next.latest = recordKey;
    return commit([{ key: recordKey, record }, { key, version: details?.version, record: next },
      stateWrite(scope, pump, current, date, confirmed ? 0 : 1, value.id), audit(scope, 'GROWER_ACTION_RECEIVED', value.id)],
    confirmed ? { confirmedAt: next.confirmedAt } : { request: view(record) }, 201);
  }

  async function operator(path: string, scope: string, pump: string, url: URL, method: string, body: unknown, commit: Commit, reply: Reply, fail: Fail) {
    if (!['intake', 'sync', 'inbox'].includes(path)) return undefined;
    const current = await state(scope, pump);
    if (path === 'intake') {
      const directoryPump = await pumpFor(scope, pump);
      if (!directoryPump || directoryPump.archived) return fail(404, 'Choose an active pump.');
      const key = stateKey(scope, pump);
      if (method === 'GET') {
        const info = current?.intake;
        return reply(200, { enabled: info?.enabled ?? false, ...(info?.enabled && sealer ? { code: await sealer.reveal(info.sealed, key) } : {}) });
      }
      const command = z.object({ action: z.enum(['enable', 'disable', 'rotate']) }).safeParse(body);
      if (method !== 'POST' || !command.success) return fail(400, 'Choose an intake action.');
      if (!sealer) return fail(503, 'Intake encryption is unavailable.');
      if (command.data.action === 'disable' && !current?.intake) return reply(200, { enabled: false });
      if (command.data.action === 'enable' && current?.intake?.enabled) return reply(200, { enabled: true });
      const next = stateWrite(scope, pump, current);
      const record = next.record as WorkflowRecord;
      const writes = [next];
      const newCode = command.data.action !== 'disable' ? randomBytes(32).toString('base64url') : undefined;
      if (newCode) {
        const digest = hash(newCode);
        record.intake = { enabled: true, hash: digest, sealed: await sealer.seal(newCode, key) };
        writes.push({ key: `INTAKE#${digest}`, record: { kind: 'intake', scope, pump } });
      } else record.intake = { ...current!.intake!, enabled: false };
      return await commit(writes, command.data.action === 'rotate' ? 'INTAKE_LINK_ROTATED' : 'INTAKE_LINK_TOGGLED', pump, {}, { enabled: Boolean(newCode) }, 200, { enabled: Boolean(newCode) })
        ?? fail(409, 'The intake link changed. Refresh it and try again.', 'QUEUE_CHANGED');
    }
    const day = operatorDate.safeParse(url.searchParams.get('date'));
    const date = day.success ? day.data : todayInIndia();
    if (method === 'GET') {
      const revision = current?.version ?? 0;
      if (path === 'sync' && noChange(url, revision)) return reply(200, { changed: false, revision });
      const record = await repository.get(planKey(scope, pump, date));
      const actual = record?.kind === 'plan' ? record.plan : null;
      const confirmations: string[] = [];
      if (actual) await Promise.all(actual.optimized.bookings.map(async (slot) => {
        const actions = await repository.get(ticketKey(planKey(scope, pump, date), slot.plotId));
        if (actions?.kind === 'ticket-actions' && actions.slot?.start === slot.start && actions.slot.end === slot.end) confirmations.push(slot.plotId);
      }));
      if (path === 'sync') return reply(200, { changed: true, revision, count: current?.pending[date] ?? 0, confirmations, plan: actual });
      if (url.searchParams.get('status') !== 'all' && current?.pendingIds) {
        const records = await Promise.all([...(current.pendingIds[date] ?? [])].reverse().map((id) => repository.get(keyFor(scope, pump, id))));
        return reply(200, { items: records.flatMap((record) => record?.kind === 'inbox' && record.entry.status === 'PENDING' ? [record.entry] : []), revision });
      }
      const prefix = url.searchParams.get('status') === 'all' ? `${date}#` : `${date}#PENDING#`;
      const records = [];
      let cursor;
      do {
        const page = await repository.indexed(group(scope, pump), prefix, cursor, true);
        records.push(...page.records);
        cursor = page.next;
      } while (cursor && records.length < 120);
      const items = records.flatMap((item) => item.kind === 'inbox' && (url.searchParams.get('status') === 'all' || item.entry.status === 'PENDING') ? [item.entry] : []);
      return reply(200, { items, revision });
    }
    if (path !== 'inbox' || method !== 'POST') return fail(405, 'This method is unavailable.', 'METHOD_NOT_ALLOWED');
    const decision = operatorDecision.safeParse(body);
    if (!decision.success) return fail(400, 'Choose a request and decision.');
    const command = decision.data;
    const key = keyFor(scope, pump, command.id);
    const pending = await repository.get(key);
    if (pending?.kind !== 'inbox') return fail(404, 'This request is unavailable.');
    if (pending.entry.status !== 'PENDING') return fail(409, 'The request has already been reviewed.', 'REQUEST_REVIEWED');
    const requestDay = pending.entry.date;
    const planId = planKey(scope, pump, requestDay);
    const stored = await repository.get(planId);
    const existing = stored?.kind === 'plan' ? stored : undefined;
    const pumpRecord = await pumpFor(scope, pump);
    const defaults = existing?.plan.settings ?? pumpRecord?.settings ?? DEFAULT_SETTINGS;
    const before = existing?.plan ?? null;
    let after = before ?? viewPlan(emptyPlan(requestDay, defaults, pump));
    if (after.status === 'COMPLETED' && command.action !== 'decline') return fail(409, 'This schedule is closed.', 'SCHEDULE_CLOSED');
    const now = new Date().toISOString();
    const writes: PendingWrite[] = [stateWrite(scope, pump, current, requestDay, -1, pending.entry.id)];
    let next = updateItem(pending, command.action === 'decline' ? 'DECLINED' : 'APPROVED', command.note);
    let action = command.action === 'decline' ? 'TURN_REQUEST_DECLINED' : 'TURN_REQUEST_APPROVED';
    let tomorrow: PlanView | undefined;
    let tomorrowRecord: PlanRecord | undefined;
    const plotId = pending.entry.plotId;
    const sourcePlot = after.plots.find((plot) => plot.id === plotId);
    const data = pending.entry.details;
    let candidates: InboxPreview['candidates'];
    if (command.action !== 'decline' && data) {
      const id = pending.entry.id;
      const directoryId = hash(data.name.normalize('NFKC').toLowerCase()).slice(0, 36);
      after = viewPlan(applyCommand(after, { type: 'add', plot: { name: data.name, crop: data.crop, minutes: data.minutes, deadline: data.deadline,
        ...(command.directory ? { directoryId } : {}) } }, id, now));
      if (command.directory) {
        const group = `${scope}#DIRECTORY`;
        const directoryKey = `${group}#${directoryId}`;
        const old = await repository.get(directoryKey);
        if (old?.kind !== 'directory') {
          const plot: DirectoryPlot = { id: directoryId, version: 1, name: data.name, crop: data.crop, minutes: data.minutes, grower: data.grower,
            phone: data.phone, language: data.language, notes: data.note, archived: false };
          writes.push({ key: directoryKey, record: { kind: 'directory', version: 1, plot, group, order: `${data.name.normalize('NFKC').toLowerCase()}#${directoryId}` } });
        } else if (old.plot.archived) return fail(409, 'A matching directory plot is archived.', 'DIRECTORY_ARCHIVED');
      }
    } else if (command.action !== 'decline' && pending.entry.kind === 'REQUEST_DEFER') {
      if (!sourcePlot || sourcePlot.deferredTo || after.completed.some((slot) => slot.plotId === plotId)) return fail(409, 'This turn can no longer be moved.', 'TURN_UNAVAILABLE');
      const day = addDays(requestDay, 1);
      const found = await repository.get(planKey(scope, pump, day));
      tomorrowRecord = found?.kind === 'plan' ? found : undefined;
      const draft = tomorrowRecord?.plan ?? emptyPlan(day, pumpRecord?.settings ?? defaults, pump);
      if (draft.plots.length >= REQUEST_LIMIT) return fail(409, 'Tomorrow already has 14 plot requests. Today’s schedule has not changed.', 'PLAN_CAP');
      tomorrow = viewPlan({ ...applyCommand(draft, { type: 'add', plot: sourcePlot }, pending.entry.id, now), status: 'DRAFT' });
      after = viewPlan({ ...after, version: after.version + 1, plots: after.plots.map((plot) => plot.id === plotId ? { ...plot, deferredTo: day } : plot),
        locked: (after.locked ?? []).filter((slot) => slot.plotId !== plotId) });
      next = { ...next, entry: { ...next.entry, movedTo: day } };
      action = 'DEFERRAL_APPROVED';
    } else if (command.action !== 'decline' && pending.entry.kind === 'REQUEST_SWAP') {
      if (!sourcePlot) return fail(409, 'This turn is unavailable.', 'TURN_UNAVAILABLE');
      const compatible = after.plots.flatMap((other) => {
        const swapped = swapSlots(after, sourcePlot.id, other.id, pending.entry.preferred);
        return swapped ? [{ id: other.id, name: other.name, slot: swapped[0] }] : [];
      });
      candidates = compatible;
      if (command.swap) {
        const selected = compatible.find(({ id }) => id === command.swap);
        const slots = selected && swapSlots(after, sourcePlot.id, selected.id, pending.entry.preferred);
        if (!slots) return fail(409, 'This swap no longer fits the deadlines.', 'SWAP_UNAVAILABLE');
        after = viewPlan({ ...after, version: after.version + 1, locked: [...(after.locked ?? []).filter(({ plotId }) => plotId !== sourcePlot.id && plotId !== selected!.id), ...slots] });
      } else if (command.action === 'approve') return fail(400, 'Select a compatible swap.');
      action = 'SWAP_APPROVED';
    } else if (pending.entry.kind === 'REQUEST_HELP' && command.action !== 'decline') action = 'GROWER_HELP_REPLIED';
    const todayVersion = existing?.plan.version ?? 0;
    const tomorrowVersion = tomorrowRecord?.plan.version ?? 0;
    if (command.action === 'preview') return reply(200, { before, after, todayVersion, ...(tomorrow ? { tomorrow, tomorrowVersion } : {}), ...(candidates ? { candidates } : {}) } satisfies InboxPreview);
    if (command.action === 'approve' && (command.todayVersion !== todayVersion || (tomorrow && command.tomorrowVersion !== tomorrowVersion))) {
      return fail(409, 'The schedule changed. Review the preview again.', 'VERSION_CONFLICT');
    }
    if (command.action === 'approve' && action !== 'GROWER_HELP_REPLIED') {
      const previous = existing ? publishedPlan(existing) : undefined;
      const previousTurns = Object.fromEntries((previous?.plots ?? []).map(({ id }) => [id, previous?.optimized.bookings.find(({ plotId }) => plotId === id) ?? null]));
      const published = viewPlan(applyCommand(after, { type: 'publish' }, pending.entry.id, now));
      writes.push({ key: planId, version: existing?.plan.version, record: {
        ...existing, kind: 'plan', publishing: true, operator: dateGroup(scope, pump), plan: published, published, previousTurns,
      } });
      if (data) {
        const minted = await links.prepareMint(planId, pending.entry.id, requestDay);
        writes.push(...minted.writes);
        next.link = minted.reference;
      }
      if (tomorrow?.date) writes.push({ key: planKey(scope, pump, tomorrow.date), version: tomorrowRecord?.plan.version,
        record: { ...tomorrowRecord, kind: 'plan', publishing: true, operator: dateGroup(scope, pump), plan: tomorrow } });
    }
    writes.push({ key, version: pending.version, record: next });
    return await commit(writes, action, pending.entry.id, { status: 'PENDING' }, { status: next.entry.status }, 200, { request: view(next) })
      ?? fail(409, 'The request or schedule changed. Review it again.', 'VERSION_CONFLICT');
  }
  return { operator, receipt, publicIntake, ticket, revisionWrite };
}

export function swapSlots(plan: PlanView, firstId: string, secondId: string, preferred?: { start: number; end: number }) {
  if (firstId === secondId) return null;
  const find = (id: string) => ({ plot: plan.plots.find((plot) => plot.id === id), slot: plan.optimized.bookings.find(({ plotId }) => plotId === id) });
  const first = find(firstId);
  const second = find(secondId);
  if (!first.plot || !second.plot || !first.slot || !second.slot) return null;
  const a = { plotId: firstId, start: second.slot.start, end: second.slot.start + first.plot.minutes };
  const b = { plotId: secondId, start: first.slot.start, end: first.slot.start + second.plot.minutes };
  const window = plan.settings ?? DEFAULT_SETTINGS;
  const blocked = [...plan.outages, ...plan.completed, ...(plan.locked ?? []).filter(({ plotId }) => plotId !== firstId && plotId !== secondId)];
  if (plan.completed.some(({ plotId }) => plotId === firstId || plotId === secondId) || overlaps(a, b) ||
    a.start < window.start || b.start < window.start || a.end > Math.min(window.end, first.plot.deadline) ||
    b.end > Math.min(window.end, second.plot.deadline) || (preferred && (a.start < preferred.start || a.end > preferred.end)) ||
    blocked.some((slot) => overlaps(slot, a) || overlaps(slot, b))) return null;
  const fixed: Booking[] = [a, b];
  const candidate = viewPlan({ ...plan, locked: [...(plan.locked ?? []).filter(({ plotId }) => plotId !== firstId && plotId !== secondId), ...fixed] });
  if (candidate.optimized.bookings.length < plan.optimized.bookings.length) return null;
  return fixed;
}
