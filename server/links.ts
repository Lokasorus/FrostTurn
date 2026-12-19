import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { GrowerView, PlanView } from '../src/domain/model.ts';
import { addDays } from '../src/domain/workspace.ts';
import type { LinkSealer } from './link-crypto.ts';
import { hash, publishedPlan, type Commit } from './operator.ts';
import type { PendingWrite, PlanRecord, RecordValue, Repository } from './repository.ts';

const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const pointer = (key: string, plotId: string) => `LINK#${hash(`${key}#${plotId}`)}`;
const shareInput = z.object({ plotId: z.string().min(1).max(36), action: z.enum(['issue', 'reveal', 'rotate', 'revoke']).default('issue') });
const receiptInput = z.object({ link: z.string().regex(/^LINK#[a-f0-9]{64}$/), version: z.number().int().positive() });

type Reply = (status: number, body: object, headers?: HeadersInit) => Response;
type Fail = (status: number, error: string, code?: string) => Response;

export function createLinks(repository: Repository, sealer?: LinkSealer) {
  function info(plan: PlanView, plotId: string, saved: RecordValue | null) {
    const existing = saved?.kind === 'link' ? saved : undefined;
    const active = Boolean(existing?.sealed && existing.linkExpiresAt > Date.now() / 1000);
    const state = active ? existing!.version > 1 ? 'Rotated/Replaced' : 'Active'
      : existing?.sealed ? 'Expired' : existing ? 'Revoked'
        : !plan.pumpId ? 'Legacy' : 'Not issued';
    const slot = plan.optimized.bookings.find((entry) => entry.plotId === plotId);
    return { active, state, expiresAt: existing?.linkExpiresAt ?? null, range: slot && { start: slot.start, end: slot.end } };
  }

  async function list(current: PlanRecord, key: string, reply: Reply) {
    const plan = publishedPlan(current);
    const published = new Set(plan?.plots.map((plot) => plot.id));
    const entries = await Promise.all(current.plan.plots.map(async ({ id }) => [id,
      plan && published.has(id) ? info(plan, id, await repository.get(pointer(key, id))).state : 'Not issued',
    ]));
    return reply(200, { states: Object.fromEntries(entries) });
  }

  async function resolve(token: string) {
    if (!tokenPattern.test(token)) return null;
    const tokenHash = hash(token);
    const share = await repository.get(`SHARE#${tokenHash}`);
    if (share?.kind !== 'share') return null;
    const [source, link] = await Promise.all([repository.get(share.planKey), repository.get(pointer(share.planKey, share.plotId))]);
    if (source?.kind !== 'plan') return null;
    if (share.linkVersion !== undefined && (link?.kind !== 'link' || link.version !== share.linkVersion || link.tokenHash !== tokenHash)) return null;
    if (share.linkVersion === undefined && link?.kind === 'link') return null;
    const plan = publishedPlan(source);
    const plot = plan?.plots.find((entry) => entry.id === share.plotId);
    if (!plan || !plot) return null;
    if (share.planKey.startsWith('OPERATOR#') && plan.date && Date.parse(`${addDays(plan.date, 2)}T00:00:00+05:30`) <= Date.now()) return null;
    return { share, source, plan, plot, link, pointerKey: pointer(share.planKey, share.plotId) };
  }

  async function read(token: string): Promise<GrowerView | null> {
    const access = await resolve(token);
    if (!access) return null;
    const { plan, plot, share, source } = access;
    const slot = plan.optimized.bookings.find((entry) => entry.plotId === plot.id);
    const oldSlot = source.previousTurns?.[plot.id];
    const scope = share.planKey.match(/^OPERATOR#[a-f0-9]{64}/)?.[0];
    const [profile, directory] = scope ? await Promise.all([
      repository.get(`${scope}#PROFILE`),
      plot.directoryId ? repository.get(`${scope}#DIRECTORY#${plot.directoryId}`) : null,
    ]) : [];
    let change: GrowerView['change'];
    if (oldSlot && !slot) change = 'MISSED';
    else if (slot && oldSlot === null) change = 'RECOVERED';
    else if (slot && oldSlot && (oldSlot.start !== slot.start || oldSlot.end !== slot.end)) change = 'SHIFTED';
    return {
      plot: { id: plot.id, name: plot.name, crop: plot.crop, minutes: plot.minutes, deadline: plot.deadline },
      date: plan.date, pump: plan.settings?.pump, location: plan.settings?.location,
      booking: slot ? { start: slot.start, end: slot.end } : null,
      deferredTo: plot.deferredTo,
      completed: plan.completed.some((entry) => entry.plotId === plot.id),
      updatedAt: plan.activity[0]?.at ?? null,
      outages: plan.outages.map(({ start, end }) => ({ start, end })),
      outageDetails: plan.outages.map(({ start, end, expectedRestore, resolved }) => ({ start, end, expectedRestore: expectedRestore ?? end, resolved: Boolean(resolved) })),
      reason: plan.reasons?.[plot.id],
      change,
      operatorPhone: profile?.kind === 'profile' ? profile.workspace.profile.phone : undefined,
      preferredLanguage: directory?.kind === 'directory' ? directory.plot.language : profile?.kind === 'profile' ? profile.workspace.profile.language : undefined,
      linkExpiresAt: scope && plan.date ? Math.min(share.expiresAt, Math.floor(Date.parse(`${addDays(plan.date, 2)}T00:00:00+05:30`) / 1000)) : share.expiresAt,
    };
  }

  async function prepareMint(key: string, plotId: string, date: string) {
    if (!sealer) throw new Error('Link encryption is unavailable.');
    const link = pointer(key, plotId);
    const state = await repository.get(link);
    const previous = state?.kind === 'link' ? state : undefined;
    const version = (previous?.version ?? 0) + 1;
    const expiresAt = Math.floor(Date.parse(`${addDays(date, 2)}T00:00:00+05:30`) / 1000);
    const token = randomBytes(32).toString('base64url');
    const lookupHash = hash(token);
    const sealed = await sealer.seal(token, link);
    const writes: PendingWrite[] = [
      { key: link, version: previous?.version, record: { kind: 'link', version, tokenHash: lookupHash, sealed, linkExpiresAt: expiresAt, expiresAt: Math.max(expiresAt + 7 * 86400, Math.ceil(Date.now() / 1000) + 8 * 86400) } },
      { key: `SHARE#${lookupHash}`, record: { kind: 'share', planKey: key, plotId, expiresAt, linkVersion: version } },
    ];
    return { writes, reference: { key: link, version }, token, expiresAt };
  }

  async function openReference(reference: { key: string; version: number }) {
    const current = await repository.get(reference.key);
    if (!sealer || current?.kind !== 'link' || !current.sealed || current.version !== reference.version || current.linkExpiresAt <= Date.now() / 1000) return undefined;
    return sealer.reveal(current.sealed, reference.key);
  }

  async function fromReceipt(receipt: object, status: number, reply: Reply, fail: Fail, replayed = false) {
    const parsed = receiptInput.safeParse(receipt);
    if (!parsed.success) return reply(status, receipt, replayed ? { 'Idempotency-Replayed': 'true' } : undefined);
    const { link, version } = parsed.data;
    const current = await repository.get(link);
    if (current?.kind !== 'link' || !current.sealed || version !== current.version || current.linkExpiresAt <= Date.now() / 1000) return fail(404, 'This grower link is unavailable.');
    if (!sealer) return fail(503, 'Grower link encryption is unavailable.', 'LINK_ENCRYPTION_UNAVAILABLE');
    const token = await sealer.reveal(current.sealed, link);
    return reply(status, { token, expiresAt: current.linkExpiresAt }, replayed ? { 'Idempotency-Replayed': 'true' } : undefined);
  }

  async function manage(current: PlanRecord, key: string, body: unknown, commit: Commit, reply: Reply, fail: Fail, method: string) {
    const parsed = shareInput.safeParse(body);
    if (!parsed.success) return fail(400, 'Choose a plot to share.');
    const { plotId, action } = parsed.data;
    const plan = publishedPlan(current);
    const plot = plan?.plots.find((entry) => entry.id === plotId);
    if (!plan || !plot) return fail(409, 'Publish the schedule before sharing this plot.', 'PUBLISH_REQUIRED');
    const link = pointer(key, plotId);
    const state = await repository.get(link);
    const existing = state?.kind === 'link' ? state : undefined;
    const valid = Boolean(existing?.sealed && existing.linkExpiresAt > Date.now() / 1000);
    if (method === 'GET') {
      const { range, ...details } = info(plan, plotId, state);
      return reply(200, { ...details, ticket: { name: plot.name, date: plan.date, range } });
    }
    if (!plan.date) return fail(400, 'This schedule has no date.');
    const expiresAt = Math.floor(Date.parse(`${addDays(plan.date, 2)}T00:00:00+05:30`) / 1000);
    const retainedUntil = Math.max(expiresAt + 7 * 86400, Math.ceil(Date.now() / 1000) + 8 * 86400);
    const version = (existing?.version ?? 0) + 1;
    if (action === 'revoke') return await commit([{
      key: link, version: existing?.version, record: { kind: 'link', version, linkExpiresAt: expiresAt, expiresAt: retainedUntil },
    }], 'LINK_REVOKED', plotId, { active: valid }, { active: false }, 200, { active: false })
      ?? fail(409, 'The link changed in another view. Open the plot again.');
    if (expiresAt <= Date.now() / 1000) return fail(409, 'This schedule is outside the grower sharing window.', 'LINK_WINDOW_CLOSED');
    if (!sealer) return fail(503, 'Grower link encryption is unavailable.', 'LINK_ENCRYPTION_UNAVAILABLE');
    if (action === 'reveal' || (action === 'issue' && valid)) {
      if (!valid || !existing) return fail(404, 'This plot has no active grower link.');
      const receipt = { link, version: existing.version };
      // Recheck the pointer version in the transaction so a concurrent rotation cannot be audited as a successful reveal.
      const committed = await commit([{ key: link, version: existing.version, record: existing }], 'LINK_REVEALED', plotId, { active: true }, { active: true }, 200, receipt);
      return committed?.ok ? fromReceipt(receipt, 200, reply, fail) : committed ?? fail(409, 'The link changed in another view.');
    }
    const token = randomBytes(32).toString('base64url');
    const tokenHash = hash(token);
    const sealed = await sealer.seal(token, link);
    const receipt = { link, version };
    const committed = await commit([
      { key: link, version: existing?.version, record: { kind: 'link', version, tokenHash, sealed, linkExpiresAt: expiresAt, expiresAt: retainedUntil } },
      { key: `SHARE#${tokenHash}`, record: { kind: 'share', planKey: key, plotId, expiresAt, linkVersion: version } },
    ], action === 'rotate' ? 'LINK_ROTATED' : 'LINK_ISSUED', plotId, { active: valid }, { active: true }, 201, receipt);
    return committed?.headers.has('Idempotency-Replayed') ? committed : committed?.ok ? reply(201, { token, expiresAt }) : committed ?? fail(409, 'The link changed in another view.');
  }
  return { read, resolve, manage, list, fromReceipt, prepareMint, openReference };
}
