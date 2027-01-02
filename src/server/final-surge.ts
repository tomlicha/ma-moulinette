import { tr } from '../shared/i18n/tr';
import { FinalSurgeAuthenticationError, FinalSurgeClient, diagnoseFinalSurgeWorkout, mapFinalSurgeWorkout, type FinalSurgeRecord } from '../infra/integrations/final-surge/index.ts';
import type { User } from './accounts.ts';
import { seal as sealCredentials, unseal as unsealCredentials } from './credential-vault.ts';
import { fitBytes, readActivityUpload } from './activity-upload.ts';

export interface FinalSurgeCredentials { email: string; password: string }
export interface FinalSurgeStore {
  load(userId: string): Promise<string | undefined>;
  save(userId: string, encrypted: string): Promise<void>;
  remove(userId: string): Promise<void>;
}
interface Accounts { userOf(req: Request): Promise<User | undefined>; mutating(req: Request): boolean }
interface LoginData { token: string; userKey: string }
const BASE = 'https://beta.finalsurge.com/api';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const SECRET_NAME = 'FINAL_SURGE_ENCRYPTION_KEY';
const seal = (value: string, secret: string) => sealCredentials(value, secret, SECRET_NAME);
const unseal = (value: string, secret: string) => unsealCredentials(value, secret, SECRET_NAME);
async function login(credentials: FinalSurgeCredentials, f: typeof fetch): Promise<LoginData> {
  const response = await f(`${BASE}/login`, {
    method: 'POST', headers: { 'content-type': 'application/json', Authorization: '' },
    body: JSON.stringify({ email: credentials.email, password: credentials.password, deviceManufacturer: '', deviceModel: 'ma-moulinette', deviceOperatingSystem: 'web', deviceUniqueIdentifier: '' }),
  });
  if (!response.ok) throw new Error(tr('Connexion Final Surge refusée (HTTP {status}).', { status: response.status }));
  const payload = await response.json() as Record<string, unknown>;
  const data = (payload.data && typeof payload.data === 'object' ? payload.data : payload) as Record<string, unknown>;
  const token = data.token ?? data.accessToken ?? data.access_token;
  const userKey = data.user_key ?? data.key ?? data.userKey ?? data.userkey ?? data.UserKey;
  if (payload.success === false || typeof token !== 'string' || (typeof userKey !== 'string' && typeof userKey !== 'number')) throw new Error(tr('Réponse de connexion Final Surge non reconnue.'));
  return { token, userKey: String(userKey) };
}
function validDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function createFinalSurge(accounts: Accounts, store: FinalSurgeStore, secret?: string, f: typeof fetch = (input, init) => fetch(input, init)) {
  return async (req: Request): Promise<Response | undefined> => {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/integrations/final-surge/')) return undefined;
    if (!accounts.mutating(req) && req.method !== 'GET') return json({ error: 'forbidden' }, 403);
    const user = await accounts.userOf(req);
    if (!user) return json({ error: 'not_signed_in' }, 401);
    if (!secret || secret.length < 32) return json({ error: 'integration_not_configured' }, 503);
    const route = url.pathname.slice('/api/integrations/final-surge/'.length);

    if (route === 'status' && req.method === 'GET') return json({ connected: !!(await store.load(user.id)) });
    if (route === 'connect' && req.method === 'POST') {
      const body = await req.json().catch(() => ({})) as Partial<FinalSurgeCredentials>;
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      if (!email || email.length > 254 || !password || password.length > 1024) return json({ error: 'invalid_credentials' }, 400);
      try {
        await login({ email, password }, f);
        await store.save(user.id, await seal(JSON.stringify({ email, password }), secret));
        return json({ connected: true });
      } catch (error) {
        return json({ error: error instanceof Error ? error.message : 'final_surge_login_failed' }, 401);
      }
    }
    if (route === 'disconnect' && req.method === 'POST') {
      await store.remove(user.id);
      return json({ connected: false });
    }
    if (route === 'workouts' && req.method === 'POST') {
      const body = await req.json().catch(() => ({})) as { startDate?: unknown; endDate?: unknown };
      if (!validDate(body.startDate) || !validDate(body.endDate) || body.startDate > body.endDate) return json({ error: 'invalid_date_range' }, 400);
      const encrypted = await store.load(user.id);
      if (!encrypted) return json({ error: 'not_connected' }, 409);
      try {
        const credentials = JSON.parse(await unseal(encrypted, secret)) as FinalSurgeCredentials;
        const session = await login(credentials, f);
        const client = new FinalSurgeClient({ accessToken: session.token, userKey: session.userKey, fetch: f });
        const summaries = await client.listWorkouts({ startDate: body.startDate, endDate: body.endDate });
        const workouts: ReturnType<typeof mapFinalSurgeWorkout>[] = [];
        const errors: string[] = [];
        const diagnostics: Array<{
          name: string;
          workoutKey?: string;
          scheduledDate?: string;
          status: 'accepted' | 'rejected' | 'error';
          reason?: string;
          sport?: string;
          stepCount: number;
        }> = [];
        for (const summary of summaries) {
          const key = summary.WorkoutKey ?? summary.workoutKey ?? summary.workout_key ?? summary.WorkoutId ?? summary.Key ?? summary.key ?? summary.Id ?? summary.id;
          const nameValue = summary.Title ?? summary.title ?? summary.Name ?? summary.name;
          const name = typeof nameValue === 'string' && nameValue.trim() ? nameValue.trim() : tr('Séance sans nom');
          const dateValue = summary.WorkoutDay ?? summary.workoutDay ?? summary.Date ?? summary.date ?? summary.ScheduledDate;
          const scheduledDate = typeof dateValue === 'string' ? dateValue.slice(0, 10) : undefined;
          if ((typeof key !== 'string' && typeof key !== 'number') || !String(key).trim()) {
            errors.push(tr('Une séance sans identifiant a été ignorée.'));
            diagnostics.push({ name, ...(scheduledDate ? { scheduledDate } : {}), status: 'error', reason: 'missing-workout-key', stepCount: 0 });
            continue;
          }
          const workoutKey = String(key);
          try {
            const builder = await client.getStructuredWorkout(workoutKey);
            const diagnostic = diagnoseFinalSurgeWorkout(builder);
            if (!diagnostic.accepted) {
              diagnostics.push({
                name, workoutKey, ...(scheduledDate ? { scheduledDate } : {}),
                status: 'rejected', reason: diagnostic.reason,
                ...(diagnostic.sport ? { sport: diagnostic.sport } : {}),
                stepCount: diagnostic.stepCount,
              });
              continue;
            }
            const mapped = mapFinalSurgeWorkout(summary as FinalSurgeRecord, builder);
            if (mapped.workout.steps.length) {
              workouts.push(mapped);
              diagnostics.push({
                name, workoutKey, ...(scheduledDate ? { scheduledDate } : {}),
                status: 'accepted', ...(diagnostic.sport ? { sport: diagnostic.sport } : {}),
                stepCount: diagnostic.stepCount,
              });
            } else {
              errors.push(tr('{name} : structure d\'intervalles vélo illisible.', { name: mapped.workout.name }));
              diagnostics.push({
                name, workoutKey, ...(scheduledDate ? { scheduledDate } : {}),
                status: 'rejected', reason: 'mapper-produced-no-steps',
                ...(diagnostic.sport ? { sport: diagnostic.sport } : {}),
                stepCount: diagnostic.stepCount,
              });
            }
          } catch {
            errors.push(tr('Une séance n’a pas pu être lue.'));
            diagnostics.push({ name, workoutKey, ...(scheduledDate ? { scheduledDate } : {}), status: 'error', reason: 'builder-fetch-failed', stepCount: 0 });
          }
        }
        return json({
          workouts,
          errors,
          diagnostics: {
            requestedRange: { startDate: body.startDate, endDate: body.endDate },
            listedCount: summaries.length,
            workouts: diagnostics,
          },
        });
      } catch (error) {
        if (error instanceof FinalSurgeAuthenticationError) return json({ error: 'final_surge_authentication_failed' }, 401);
        return json({ error: error instanceof Error ? error.message : 'final_surge_sync_failed' }, 502);
      }
    }
    if (route === 'activity' && req.method === 'POST') {
      const upload = await readActivityUpload(req);
      if ('error' in upload) return json({ error: upload.error }, upload.error === 'activity_too_large' ? 413 : 400);
      const encrypted = await store.load(user.id);
      if (!encrypted) return json({ error: 'not_connected' }, 409);
      try {
        const credentials = JSON.parse(await unseal(encrypted, secret)) as FinalSurgeCredentials;
        const session = await login(credentials, f);
        const client = new FinalSurgeClient({ accessToken: session.token, userKey: session.userKey, fetch: f });
        // Final Surge n'offre pas de dépôt sur une séance précise : il traite le fichier et le range au jour de la sortie.
        await client.uploadActivity(fitBytes(upload.fit), upload.fileName);
        return json({ sent: true, attached: false });
      } catch (error) {
        if (error instanceof FinalSurgeAuthenticationError) return json({ error: 'final_surge_authentication_failed' }, 401);
        return json({ error: error instanceof Error ? error.message : 'final_surge_upload_failed' }, 502);
      }
    }
    return json({ error: 'not_found' }, 404);
  };
}
