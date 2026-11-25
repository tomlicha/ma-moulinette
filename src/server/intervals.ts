/**
 * intervals.icu : séances planifiées vers l'application, séances de l'éditeur vers le calendrier, sorties FIT vers l'activité.
 * La connexion est la clé d'API personnelle du cycliste (Paramètres → Développeur dans intervals.icu) : pas de mot de passe,
 * pas d'OAuth. Elle est vérifiée chez intervals.icu avant d'être gardée, chiffrée (AES-GCM) avant D1 ; elle ne revient jamais
 * au navigateur. Routes (sous `/api/integrations/intervals/`) : status, connect, disconnect, workouts, send, upload.
 * Spécification : docs/integrations/intervals.md.
 */
import { IntervalsConversionError, toIntervalsText } from '../domain/workout/intervals.ts';
import { readWireWorkout } from '../domain/workout/wire.ts';
import {
  INTERVALS_SITE, IntervalsAuthenticationError, IntervalsClient, IntervalsHttpError, diagnoseIntervalsWorkout, mapIntervalsWorkout,
  type MappedIntervalsWorkout,
} from '../infra/integrations/intervals/index.ts';
import type { User } from './accounts.ts';
import { seal, unseal } from './credential-vault.ts';

export interface IntervalsStore {
  load(userId: string): Promise<string | undefined>;
  save(userId: string, encrypted: string): Promise<void>;
  remove(userId: string): Promise<void>;
}
interface Accounts { userOf(req: Request): Promise<User | undefined>; mutating(req: Request): boolean }

const SECRET_NAME = 'INTERVALS_ENCRYPTION_KEY';
const ROOT = '/api/integrations/intervals/';
const MAX_FIT_BYTES = 10 * 1024 * 1024;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

function validDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

interface WorkoutDiagnostic {
  name: string;
  workoutKey?: string;
  scheduledDate?: string;
  status: 'accepted' | 'rejected' | 'error';
  reason?: string;
  sport?: string;
  stepCount: number;
}

export function createIntervals(accounts: Accounts, store: IntervalsStore, secret?: string, f: typeof fetch = (input, init) => fetch(input, init)) {
  const configured = !!secret && secret.length >= 32;

  /** Réponse d'une erreur d'intervals.icu : clé refusée (à reconnecter), refus, limite ou service indisponible. */
  const failure = (error: unknown): Response => {
    if (error instanceof IntervalsAuthenticationError) return json({ error: 'intervals_authentication_failed' }, 401);
    if (error instanceof IntervalsHttpError && error.status === 429) return json({ error: 'intervals_rate_limited' }, 429);
    if (error instanceof IntervalsHttpError && error.status >= 400 && error.status < 500) return json({ error: 'intervals_rejected' }, 422);
    return json({ error: 'intervals_unavailable' }, 502);
  };

  async function clientOf(userId: string): Promise<IntervalsClient | undefined> {
    const encrypted = await store.load(userId);
    if (!encrypted) return undefined;
    const { apiKey } = JSON.parse(await unseal(encrypted, secret!, SECRET_NAME)) as { apiKey: string };
    return new IntervalsClient({ apiKey, fetch: f });
  }

  async function workouts(req: Request, client: IntervalsClient): Promise<Response> {
    const body = await req.json().catch(() => ({})) as { startDate?: unknown; endDate?: unknown };
    if (!validDate(body.startDate) || !validDate(body.endDate) || body.startDate > body.endDate) return json({ error: 'invalid_date_range' }, 400);
    const records = await client.listWorkouts(body.startDate, body.endDate);
    const mappedWorkouts: MappedIntervalsWorkout[] = [];
    const errors: string[] = [];
    const diagnostics: WorkoutDiagnostic[] = [];
    for (const record of records) {
      const name = typeof record.name === 'string' && record.name.trim() ? record.name.trim() : 'Séance sans nom';
      const key = record.id;
      const workoutKey = (typeof key === 'string' || typeof key === 'number') && String(key).trim() ? String(key) : undefined;
      const scheduledDate = typeof record.start_date_local === 'string' ? record.start_date_local.slice(0, 10) : undefined;
      const where = { name, ...(workoutKey ? { workoutKey } : {}), ...(scheduledDate ? { scheduledDate } : {}) };
      if (!workoutKey) {
        errors.push('Une séance sans identifiant a été ignorée.');
        diagnostics.push({ ...where, status: 'error', reason: 'missing-workout-key', stepCount: 0 });
        continue;
      }
      try {
        const diagnostic = diagnoseIntervalsWorkout(record);
        const sport = diagnostic.sport ? { sport: diagnostic.sport } : {};
        if (!diagnostic.accepted) {
          diagnostics.push({ ...where, status: 'rejected', ...(diagnostic.reason ? { reason: diagnostic.reason } : {}), ...sport, stepCount: diagnostic.stepCount });
          continue;
        }
        mappedWorkouts.push(mapIntervalsWorkout(record));
        diagnostics.push({ ...where, status: 'accepted', ...sport, stepCount: diagnostic.stepCount });
      } catch {
        errors.push('Une séance n’a pas pu être lue.');
        diagnostics.push({ ...where, status: 'error', reason: 'mapping-failed', stepCount: 0 });
      }
    }
    return json({
      workouts: mappedWorkouts,
      errors,
      diagnostics: { requestedRange: { startDate: body.startDate, endDate: body.endDate }, listedCount: records.length, workouts: diagnostics },
    });
  }

  async function send(req: Request, client: IntervalsClient): Promise<Response> {
    const body = await req.json().catch(() => ({})) as { workout?: unknown; date?: unknown };
    const workout = readWireWorkout(body.workout);
    if (!workout) return json({ error: 'invalid_workout' }, 400);
    if (!validDate(body.date)) return json({ error: 'invalid_date' }, 400);
    let converted: ReturnType<typeof toIntervalsText>;
    try { converted = toIntervalsText(workout); }
    catch (e) { return json({ error: 'cannot_convert', message: e instanceof IntervalsConversionError ? e.message : 'Séance non convertible.' }, 422); }
    const created = await client.createWorkout({ date: body.date, name: workout.name, description: converted.text });
    return json({ sent: true, ...(created.id ? { eventId: created.id } : {}), date: body.date, notes: converted.notes });
  }

  async function upload(req: Request, client: IntervalsClient, url: URL): Promise<Response> {
    const fit = new Uint8Array(await req.arrayBuffer());
    if (!fit.length) return json({ error: 'empty' }, 400);
    if (fit.length > MAX_FIT_BYTES) return json({ error: 'too_large' }, 413);
    const name = (url.searchParams.get('name') ?? '').slice(0, 120) || 'Sortie Ma Moulinette';
    const externalId = (url.searchParams.get('externalId') ?? '').slice(0, 80) || `mamoulinette-${Date.now()}`;
    const result = await client.uploadActivity(fit, { name, externalId });
    return json({ created: result.created, ...(result.activityId ? { activityId: result.activityId, activityUrl: `${INTERVALS_SITE}/activities/${result.activityId}` } : {}) });
  }

  return async (req: Request): Promise<Response | undefined> => {
    const url = new URL(req.url);
    if (!url.pathname.startsWith(ROOT)) return undefined;
    if (!accounts.mutating(req) && req.method !== 'GET') return json({ error: 'forbidden' }, 403);
    const user = await accounts.userOf(req);
    if (!user) return json({ error: 'not_signed_in' }, 401);
    const route = url.pathname.slice(ROOT.length);

    if (route === 'status' && req.method === 'GET') {
      if (!configured) return json({ configured: false, connected: false });
      return json({ configured: true, connected: !!(await store.load(user.id)) });
    }
    if (!configured) return json({ error: 'integration_not_configured' }, 503);

    if (route === 'connect' && req.method === 'POST') {
      const body = await req.json().catch(() => ({})) as { apiKey?: unknown };
      const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
      if (!apiKey || apiKey.length > 200 || /[^\x21-\x7e]/.test(apiKey)) return json({ error: 'invalid_credentials' }, 400);
      try {
        // La clé n'est gardée qu'une fois vérifiée chez intervals.icu.
        const athlete = await new IntervalsClient({ apiKey, fetch: f }).athlete();
        await store.save(user.id, await seal(JSON.stringify({ apiKey }), secret!, SECRET_NAME));
        return json({ connected: true, ...(athlete.name ? { athlete: athlete.name } : {}) });
      } catch (error) {
        return failure(error);
      }
    }
    if (route === 'disconnect' && req.method === 'POST') {
      await store.remove(user.id);
      return json({ connected: false });
    }

    const handlers: Record<string, (client: IntervalsClient) => Promise<Response>> = {
      workouts: (c) => workouts(req, c),
      send: (c) => send(req, c),
      upload: (c) => upload(req, c, url),
    };
    const handle = handlers[route];
    if (handle && req.method === 'POST') {
      try {
        const client = await clientOf(user.id);
        if (!client) return json({ error: 'not_connected' }, 409);
        return await handle(client);
      } catch (error) {
        return failure(error);
      }
    }
    return json({ error: 'not_found' }, 404);
  };
}
