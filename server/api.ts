import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { commandSchema } from '../src/domain/validation.ts';
import { applyCommand, PlanError, samplePlan, viewPlan } from '../src/domain/plan.ts';
import type { Repository } from './repository.ts';

const requestSchema = z.object({ version: z.number().int().positive(), command: commandSchema });
const shareSchema = z.object({ plotId: z.string().min(1).max(36) });
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const maxBodyBytes = 8192;

function keyFor(prefix: string, token: string) {
  return `${prefix}#${createHash('sha256').update(token).digest('hex')}`;
}

export function createApi(repository: Repository) {
  return async (request: Request): Promise<Response> => {
    const path = new URL(request.url).pathname;
    const method = request.method;
    const reply = (status: number, body: object) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
    const fail = (status: number, error: string) => reply(status, { error });

    async function readBody() {
      const raw = await request.text();
      if (Buffer.byteLength(raw) > maxBodyBytes) throw new PlanError('The update is too large.');
      try { return JSON.parse(raw) as unknown; } catch { throw new PlanError('Send a valid JSON update.'); }
    }

    try {
      if (path === '/api/health' && method === 'GET') return reply(200, { status: 'ok' });
      if (path === '/api/plans' && method === 'POST') {
        const token = randomBytes(32).toString('base64url');
        const plan = viewPlan(samplePlan());
        const expiresAt = Math.floor(Date.now() / 1000) + 7 * 86400;
        await repository.create(keyFor('PLAN', token), { kind: 'plan', expiresAt, plan });
        return reply(201, { token, plan });
      }

      const token = request.headers.get('authorization')?.replace(/^Bearer /i, '') ?? '';
      if (!tokenPattern.test(token)) return fail(401, 'Open a valid FrostTurn session or grower link.');
      if (path === '/api/grower' && method === 'GET') {
        const share = await repository.get(keyFor('SHARE', token));
        if (share?.kind !== 'share') return fail(404, 'This grower link has expired or is unavailable.');
        const source = await repository.get(share.planKey);
        if (source?.kind !== 'plan') return fail(404, 'This grower link has expired or is unavailable.');
        const plot = source.plan.plots.find((entry) => entry.id === share.plotId);
        if (!plot) return fail(404, 'This plot is no longer in the plan.');
        const slot = source.plan.optimized.bookings.find((entry) => entry.plotId === plot.id);
        return reply(200, {
          plot,
          booking: slot ? { start: slot.start, end: slot.end } : null,
          completed: source.plan.completed.some((entry) => entry.plotId === plot.id),
          updatedAt: source.plan.activity[0]?.at ?? null,
          outages: source.plan.outages.map(({ start, end }) => ({ start, end })),
        });
      }

      const key = keyFor('PLAN', token);
      const current = await repository.get(key);
      if (current?.kind !== 'plan') return fail(404, 'This plan has expired. Open a new demo plan.');
      if (path === '/api/plan' && method === 'GET') return reply(200, { plan: current.plan });

      if (path === '/api/plan' && method === 'PATCH') {
        const payload = requestSchema.safeParse(await readBody());
        if (!payload.success) return fail(400, payload.error.issues[0]?.message ?? 'Invalid update.');
        const { version, command } = payload.data;
        const conflict = () => fail(409, 'The plan changed in another view. The latest schedule has been loaded. Review it and try again.');
        if (version !== current.plan.version) return conflict();
        const plan = viewPlan(applyCommand(current.plan, command, randomUUID(), new Date().toISOString()));
        if (!(await repository.update(key, version, { ...current, plan }))) return conflict();
        return reply(200, { plan });
      }

      if (path === '/api/share' && method === 'POST') {
        const payload = shareSchema.safeParse(await readBody());
        if (!payload.success) return fail(400, 'Choose a plot to share.');
        const { plotId } = payload.data;
        if (!current.plan.plots.some((plot) => plot.id === plotId)) return fail(404, 'This plot is no longer in the plan.');
        const shareToken = randomBytes(32).toString('base64url');
        await repository.create(keyFor('SHARE', shareToken), { kind: 'share', planKey: key, plotId, expiresAt: current.expiresAt });
        return reply(201, { token: shareToken });
      }

      return fail(404, 'This FrostTurn route does not exist.');
    } catch (error) {
      if (error instanceof PlanError) return fail(400, error.message);
      console.error('FrostTurn API request failed', { method, path, errorName: error instanceof Error ? error.name : 'Unknown' });
      return fail(500, 'FrostTurn could not save or load your plan. Please try again.');
    }
  };
}
