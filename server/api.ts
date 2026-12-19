import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { commandSchema } from '../src/domain/validation.ts';
import { applyCommand, PlanError, samplePlan, viewPlan } from '../src/domain/plan.ts';
import type { OperatorAuthConfig } from '../src/domain/model.ts';
import type { Repository } from './repository.ts';
import { operatorRoute } from './operator.ts';
import { createLinks } from './links.ts';
import { LinkEncryptionError, type LinkSealer } from './link-crypto.ts';
import type { createAudio } from './audio.ts';
import { createWorkflow } from './workflow.ts';

const requestSchema = z.object({ version: z.number().int().positive(), command: commandSchema });
const shareSchema = z.object({ plotId: z.string().min(1).max(36) });
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const maxBodyBytes = 8192;

function keyFor(prefix: string, token: string) {
  return `${prefix}#${createHash('sha256').update(token).digest('hex')}`;
}

export function createApi(repository: Repository, auth?: OperatorAuthConfig, enableLegacyTestSessions = false, sealer?: LinkSealer, audio?: ReturnType<typeof createAudio>) {
  const links = createLinks(repository, sealer);
  const workflow = createWorkflow(repository, links, sealer);
  return async (request: Request, operatorId?: string, requestId: string = randomUUID()): Promise<Response> => {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;
    const reply = (status: number, body: object, extra?: HeadersInit) => {
      const headers = new Headers(extra);
      headers.set('Cache-Control', 'no-store');
      headers.set('X-Request-Id', requestId);
      headers.set('X-Content-Type-Options', 'nosniff');
      headers.set('Cross-Origin-Resource-Policy', 'same-origin');
      headers.set('Referrer-Policy', 'no-referrer');
      return Response.json(status >= 400 ? { ...body, requestId } : body, { status, headers });
    };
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
      if (path === '/api/intake' || path.startsWith('/api/intake/')) return await workflow.publicIntake(path.split('/')[3] ?? token, request, reply, fail, readBody);
      if (path === '/api/request-status' || path.startsWith('/api/request-status/')) return await workflow.receipt(path.split('/')[3] ?? token, request, reply, fail);
      const growerWorkflow = /^\/api\/grower(?:\/([^/]+))?\/(poll|action)$/.exec(path);
      if (growerWorkflow) return await workflow.ticket(growerWorkflow[1] ?? token, request, reply, fail, readBody);
      const audioPath = /^\/api\/grower\/([A-Za-z0-9_-]+)\/audio$/.exec(path);
      if (path === '/api/grower/audio' || audioPath) {
        if (method !== 'GET') return fail(405, 'Grower audio is read-only.', 'METHOD_NOT_ALLOWED');
        const view = await links.read(audioPath?.[1] ?? token);
        if (!view) return fail(404, 'This grower link has expired or is unavailable.');
        if (!audio) return fail(503, 'Cloud audio is unavailable.', 'AUDIO_DISABLED');
        const language = url.searchParams.get('lang') ?? 'en';
        if (language !== 'en' && language !== 'hi') return fail(400, 'Choose Hindi or English.');
        try {
          const result = await audio(view, language);
          return reply(200, { url: result.url, expiresAt: result.expiresAt }, { 'X-FrostTurn-Audio-Cache': result.cacheHit ? 'hit' : 'miss' });
        } catch {
          return fail(503, 'Cloud audio is temporarily unavailable.', 'AUDIO_UNAVAILABLE');
        }
      }
      if (path === '/api/grower' && (method === 'GET' || method === 'HEAD')) {
        const view = await links.read(token);
        const response = view ? reply(200, view) : fail(404, 'This grower link has expired or is unavailable.');
        return method === 'HEAD' ? new Response(null, { status: response.status, headers: response.headers }) : response;
      }
      if (path === '/api/grower') return fail(405, 'Grower access is read-only.', 'METHOD_NOT_ALLOWED');

      if (path.startsWith('/api/operator/')) {
        if (!operatorId) return fail(401, 'Sign in to open your pump workspace.');
        return await operatorRoute(repository, request, operatorId, reply, fail, readBody, links, workflow);
      }

      if (!enableLegacyTestSessions) return fail(404, 'This FrostTurn route does not exist.');
      if (!tokenPattern.test(token)) return fail(401, 'Open a valid test session.');
      const key = keyFor('PLAN', token);
      const current = await repository.get(key);
      if (current?.kind !== 'plan') return fail(404, 'This test plan is unavailable.');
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
        const scheduleDay = current.plan.date ? Date.parse(`${current.plan.date}T00:00:00+05:30`) : 0;
        const expiresAt = current.expiresAt ?? Math.floor(Math.max(scheduleDay, Date.now()) / 1000) + 7 * 86400;
        if (!(await repository.create(keyFor('SHARE', shareToken), { kind: 'share', planKey: key, plotId, expiresAt }))) return fail(503, 'Try creating the grower link again.');
        return reply(201, { token: shareToken });
      }

      return fail(404, 'This FrostTurn route does not exist.');
    } catch (error) {
      if (error instanceof PlanError) return fail(400, error.message);
      if (error instanceof LinkEncryptionError) return fail(503, 'Grower link encryption is temporarily unavailable.', 'LINK_ENCRYPTION_UNAVAILABLE');
      return fail(500, 'FrostTurn could not save or load your plan. Please try again.');
    }
  };
}
