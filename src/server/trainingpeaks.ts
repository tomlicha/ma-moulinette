import { tr } from '../shared/i18n/tr';
import {
  TrainingPeaksAuthenticationError, TrainingPeaksClient, diagnoseTrainingPeaksWorkout, loginTrainingPeaks, mapTrainingPeaksWorkout,
  type MappedTrainingPeaksWorkout,
} from '../infra/integrations/trainingpeaks/index.ts';
import type { User } from './accounts.ts';
import { seal, unseal } from './credential-vault.ts';
import { readActivityUpload } from './activity-upload.ts';

export interface TrainingPeaksCredentials { username: string; password: string }
export interface TrainingPeaksStore {
  load(userId: string): Promise<string | undefined>;
  save(userId: string, encrypted: string): Promise<void>;
  remove(userId: string): Promise<void>;
}
interface Accounts { userOf(req: Request): Promise<User | undefined>; mutating(req: Request): boolean }

const SECRET_NAME = 'TRAINING_PEAKS_ENCRYPTION_KEY';
const ROOT = '/api/integrations/trainingpeaks/';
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

export function createTrainingPeaks(accounts: Accounts, store: TrainingPeaksStore, secret?: string, f: typeof fetch = (input, init) => fetch(input, init)) {
  return async (req: Request): Promise<Response | undefined> => {
    const url = new URL(req.url);
    if (!url.pathname.startsWith(ROOT)) return undefined;
    if (!accounts.mutating(req) && req.method !== 'GET') return json({ error: 'forbidden' }, 403);
    const user = await accounts.userOf(req);
    if (!user) return json({ error: 'not_signed_in' }, 401);
    if (!secret || secret.length < 32) return json({ error: 'integration_not_configured' }, 503);
    const route = url.pathname.slice(ROOT.length);

    if (route === 'status' && req.method === 'GET') return json({ connected: !!(await store.load(user.id)) });

    if (route === 'connect' && req.method === 'POST') {
      const body = await req.json().catch(() => ({})) as Partial<TrainingPeaksCredentials>;
      // Identifiant TrainingPeaks (50 caractères au plus sur leur formulaire), pas une adresse courriel : on ne touche pas à la casse.
      const username = typeof body.username === 'string' ? body.username.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      if (!username || username.length > 50 || !password || password.length > 1024) return json({ error: 'invalid_credentials' }, 400);
      try {
        // Les identifiants ne sont gardés qu'une fois vérifiés auprès de TrainingPeaks.
        await loginTrainingPeaks(username, password, f);
        await store.save(user.id, await seal(JSON.stringify({ username, password }), secret, SECRET_NAME));
        return json({ connected: true });
      } catch (error) {
        return json({ error: error instanceof Error ? error.message : 'training_peaks_login_failed' }, 401);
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
        const credentials = JSON.parse(await unseal(encrypted, secret, SECRET_NAME)) as TrainingPeaksCredentials;
        const authCookie = await loginTrainingPeaks(credentials.username, credentials.password, f);
        const client = new TrainingPeaksClient({ authCookie, fetch: f });
        // Une seule lecture : la structure d'intervalles vient avec chaque séance planifiée.
        const records = await client.listWorkouts({ startDate: body.startDate, endDate: body.endDate });
        const workouts: MappedTrainingPeaksWorkout[] = [];
        const errors: string[] = [];
        const diagnostics: WorkoutDiagnostic[] = [];
        for (const record of records) {
          const name = typeof record.title === 'string' && record.title.trim() ? record.title.trim() : tr('Séance sans nom');
          const key = record.workoutId;
          const workoutKey = (typeof key === 'string' || typeof key === 'number') && String(key).trim() ? String(key) : undefined;
          const scheduledDate = typeof record.workoutDay === 'string' ? record.workoutDay.slice(0, 10) : undefined;
          const where = { name, ...(workoutKey ? { workoutKey } : {}), ...(scheduledDate ? { scheduledDate } : {}) };
          if (!workoutKey) {
            errors.push(tr('Une séance sans identifiant a été ignorée.'));
            diagnostics.push({ ...where, status: 'error', reason: 'missing-workout-key', stepCount: 0 });
            continue;
          }
          try {
            const diagnostic = diagnoseTrainingPeaksWorkout(record);
            const sport = diagnostic.sport ? { sport: diagnostic.sport } : {};
            if (!diagnostic.accepted) {
              diagnostics.push({ ...where, status: 'rejected', ...(diagnostic.reason ? { reason: diagnostic.reason } : {}), ...sport, stepCount: diagnostic.stepCount });
              continue;
            }
            const mapped = mapTrainingPeaksWorkout(record);
            if (mapped.workout.steps.length) {
              workouts.push(mapped);
              diagnostics.push({ ...where, status: 'accepted', ...sport, stepCount: diagnostic.stepCount });
            } else {
              errors.push(tr('{name} : structure d\'intervalles vélo illisible.', { name: mapped.workout.name }));
              diagnostics.push({ ...where, status: 'rejected', reason: 'mapper-produced-no-steps', ...sport, stepCount: diagnostic.stepCount });
            }
          } catch {
            errors.push(tr('Une séance n’a pas pu être lue.'));
            diagnostics.push({ ...where, status: 'error', reason: 'mapping-failed', stepCount: 0 });
          }
        }
        return json({
          workouts,
          errors,
          diagnostics: { requestedRange: { startDate: body.startDate, endDate: body.endDate }, listedCount: records.length, workouts: diagnostics },
        });
      } catch (error) {
        if (error instanceof TrainingPeaksAuthenticationError) return json({ error: 'training_peaks_authentication_failed' }, 401);
        return json({ error: error instanceof Error ? error.message : 'training_peaks_sync_failed' }, 502);
      }
    }
    if (route === 'activity' && req.method === 'POST') {
      const upload = await readActivityUpload(req);
      if ('error' in upload) return json({ error: upload.error }, upload.error === 'activity_too_large' ? 413 : 400);
      const encrypted = await store.load(user.id);
      if (!encrypted) return json({ error: 'not_connected' }, 409);
      try {
        const credentials = JSON.parse(await unseal(encrypted, secret, SECRET_NAME)) as TrainingPeaksCredentials;
        const client = new TrainingPeaksClient({ authCookie: await loginTrainingPeaks(credentials.username, credentials.password, f), fetch: f });
        // Avec la séance planifiée, le fichier s'y pose : TrainingPeaks la marque réalisée (prévu face au réalisé).
        const result = await client.uploadActivity({
          data: upload.fit, fileName: upload.fileName, workoutDay: upload.workoutDay, ...(upload.workoutKey ? { workoutId: upload.workoutKey } : {}),
        });
        return json({ sent: true, attached: !!upload.workoutKey, workoutIds: result.workoutIds });
      } catch (error) {
        if (error instanceof TrainingPeaksAuthenticationError) return json({ error: 'training_peaks_authentication_failed' }, 401);
        return json({ error: error instanceof Error ? error.message : 'training_peaks_upload_failed' }, 502);
      }
    }
    return json({ error: 'not_found' }, 404);
  };
}
