import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { commandSchema, operatorDate, planSettingsSchema, workspaceSchema } from '../src/domain/validation.ts';
import { applyCommand, emptyPlan, PlanError, samplePlan, viewPlan } from '../src/domain/plan.ts';
import { todayInIndia, type OperatorAuthConfig } from '../src/domain/model.ts';
import type { Repository } from './repository.ts';

const requestSchema = z.object({ version: z.number().int().positive(), command: commandSchema });
const shareSchema = z.object({ plotId: z.string().min(1).max(36) });
const profileSchema = z.object({ version: z.number().int().nonnegative(), workspace: workspaceSchema });
const planCreateSchema = planSettingsSchema.and(z.object({ useStarterPlots: z.boolean().optional() }));
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const maxBodyBytes = 8192;

function keyFor(prefix: string, token: string) {
  return `${prefix}#${createHash('sha256').update(token).digest('hex')}`;
}

export function createApi(repository: Repository, auth?: OperatorAuthConfig, enableLegacyTestSessions = false) {
  return async (request: Request, operatorId?: string, requestId: string = randomUUID()): Promise<Response> => {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;
    const reply = (status: number, body: object) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } });
    const fail = (status: number, error: string, code = ({ 400: 'INVALID_INPUT', 401: 'SIGN_IN_REQUIRED', 404: 'NOT_FOUND', 409: 'VERSION_CONFLICT', 500: 'STORAGE_FAILURE', 503: 'TEMPORARILY_UNAVAILABLE' } as Record<number, string>)[status]) => reply(status, { error, code, requestId });

    async function readBody() {
      const raw = await request.text();
      if (Buffer.byteLength(raw) > maxBodyBytes) throw new PlanError('The update is too large.');
      try { return JSON.parse(raw) as unknown; } catch { throw new PlanError('Send a valid JSON update.'); }
    }

    try {
      if (path === '/api/health' && method === 'GET') return reply(200, { status: 'ok' });
      if (path === '/api/config' && method === 'GET') return reply(200, { auth: auth ?? null });
      if (enableLegacyTestSessions && path === '/api/plans' && method === 'POST') {
        const token = randomBytes(32).toString('base64url');
        const plan = viewPlan(samplePlan());
        const expiresAt = Math.floor(Date.now() / 1000) + 7 * 86400;
        if (!(await repository.create(keyFor('PLAN', token), { kind: 'plan', expiresAt, plan }))) return fail(503, 'Try opening a new demo session.');
        return reply(201, { token, plan });
      }

      const token = request.headers.get('authorization')?.replace(/^Bearer /i, '') ?? '';
      if (path === '/api/grower' && method === 'GET') {
        if (!tokenPattern.test(token)) return fail(401, 'Open a valid grower link.');
        const share = await repository.get(keyFor('SHARE', token));
        if (share?.kind !== 'share') return fail(404, 'This grower link has expired or is unavailable.');
        const source = await repository.get(share.planKey);
        if (source?.kind !== 'plan') return fail(404, 'This grower link has expired or is unavailable.');
        const plot = source.plan.plots.find((entry) => entry.id === share.plotId);
        if (!plot) return fail(404, 'This plot is no longer in the plan.');
        const slot = source.plan.optimized.bookings.find((entry) => entry.plotId === plot.id);
        return reply(200, {
          plot,
          date: source.plan.date,
          pump: source.plan.settings?.pump,
          location: source.plan.settings?.location,
          booking: slot ? { start: slot.start, end: slot.end } : null,
          completed: source.plan.completed.some((entry) => entry.plotId === plot.id),
          updatedAt: source.plan.activity[0]?.at ?? null,
          outages: source.plan.outages.map(({ start, end }) => ({ start, end })),
        });
      }

      const isOperator = path.startsWith('/api/operator/');
      const action = isOperator ? path.replace('/api/operator/', '/api/') : path;
      let key: string;
      if (isOperator) {
        if (!operatorId) return fail(401, 'Sign in to open your pump workspace.');
        const operator = keyFor('OPERATOR', operatorId);
        const profileKey = `${operator}#PROFILE`;
        if (action === '/api/profile') {
          if (method === 'GET') {
            const record = await repository.get(profileKey);
            return reply(200, { profile: record?.kind === 'profile' ? { version: record.version, workspace: record.workspace } : null });
          }
          if (method !== 'PUT') return fail(405, 'Use GET or PUT to manage the operator profile.', 'METHOD_NOT_ALLOWED');
          const payload = profileSchema.safeParse(await readBody());
          if (!payload.success) return fail(400, payload.error.issues[0]?.message ?? 'Enter valid workspace details.');
          const { version, workspace } = payload.data;
          const next = { kind: 'profile' as const, version: version + 1, workspace };
          const saved = version === 0 ? await repository.create(profileKey, next) : await repository.updateProfile(profileKey, version, next);
          return saved ? reply(version ? 200 : 201, { profile: { version: next.version, workspace } })
            : fail(409, 'Your profile changed in another tab. Reload it before making changes.');
        }
        if (action === '/api/dates' && method === 'GET') return reply(200, { dates: await repository.upcomingDates(operator, todayInIndia()) });
        const date = operatorDate.safeParse(url.searchParams.get('date'));
        if (!date.success) return fail(400, 'Choose a valid schedule date.');
        key = `${operator}#${date.data}`;
        if (action === '/api/plan' && method === 'PUT') {
          const input = planCreateSchema.safeParse(await readBody());
          if (!input.success) return fail(400, input.error.issues[0]?.message ?? 'Enter valid pump details.');
          const { useStarterPlots, ...settings } = input.data;
          let next = emptyPlan(date.data, settings);
          if (useStarterPlots) {
            const profile = await repository.get(profileKey);
            if (profile?.kind !== 'profile') return fail(400, 'Save the workspace before adding its starter plots.');
            for (const plot of profile.workspace.plots) next = applyCommand(next, { type: 'add', plot }, randomUUID(), new Date().toISOString());
          }
          const plan = viewPlan(next);
          if (await repository.create(key, { kind: 'plan', operator, plan })) return reply(201, { plan });
          const existing = await repository.get(key);
          return existing?.kind === 'plan' ? reply(200, { plan: existing.plan }) : fail(409, 'Reload this date before creating its schedule.');
        }
      } else {
        if (!enableLegacyTestSessions) return fail(404, 'This FrostTurn route does not exist.');
        if (!tokenPattern.test(token)) return fail(401, 'Open a valid FrostTurn session.');
        key = keyFor('PLAN', token);
      }

      const current = await repository.get(key);
      if (isOperator && action === '/api/plan' && method === 'GET') return reply(200, { plan: current?.kind === 'plan' ? current.plan : null });
      if (current?.kind !== 'plan') return fail(404, 'This plan has expired. Open a new demo plan.');
      if (action === '/api/plan' && method === 'GET') return reply(200, { plan: current.plan });

      if (action === '/api/plan' && method === 'PATCH') {
        const payload = requestSchema.safeParse(await readBody());
        if (!payload.success) return fail(400, payload.error.issues[0]?.message ?? 'Invalid update.');
        const { version, command } = payload.data;
        if (isOperator && command.type === 'reset') return fail(400, 'Reset is available only in the sample plan.');
        const conflict = () => fail(409, 'The plan changed in another view. The latest schedule has been loaded. Review it and try again.');
        if (version !== current.plan.version) return conflict();
        const plan = viewPlan(applyCommand(current.plan, command, randomUUID(), new Date().toISOString()));
        if (!(await repository.update(key, version, { ...current, plan }))) return conflict();
        return reply(200, { plan });
      }

      if (action === '/api/share' && method === 'POST') {
        const payload = shareSchema.safeParse(await readBody());
        if (!payload.success) return fail(400, 'Choose a plot to share.');
        const { plotId } = payload.data;
        if (!current.plan.plots.some((plot) => plot.id === plotId)) return fail(404, 'This plot is no longer in the plan.');
        const shareToken = randomBytes(32).toString('base64url');
        const scheduleDay = current.plan.date ? Date.parse(`${current.plan.date}T00:00:00+05:30`) : 0;
        const expiresAt = current.expiresAt ?? Math.floor(Math.max(scheduleDay, Date.now()) / 1000) + 7 * 86400;
        if (!(await repository.create(keyFor('SHARE', shareToken), { kind: 'share', planKey: key, plotId, expiresAt }))) return fail(503, 'Try creating the grower link again.');
        return reply(201, { token: shareToken });
      }

      return fail(404, 'This FrostTurn route does not exist.');
    } catch (error) {
      if (error instanceof PlanError) return fail(400, error.message);
      console.error(JSON.stringify({ level: 'error', requestId, method, code: 'STORAGE_FAILURE', errorName: error instanceof Error ? error.name : 'Unknown' }));
      return fail(500, 'FrostTurn could not save or load your plan. Please try again.');
    }
  };
}
