/**
 * Le corps d'un renvoi de sortie vers une plateforme (`POST /api/integrations/<plateforme>/activity`) : le fichier FIT en
 * base64, son nom, le jour de la séance et, s'il y en a une, la séance planifiée d'origine. Partagé par TrainingPeaks et
 * Final Surge ; la page l'envoie par src/infra/net/activity-upload.ts.
 */
export interface ActivityUploadBody {
  /** Fichier FIT en base64. */
  fit: string;
  fileName: string;
  /** Jour de la sortie chez le cycliste, AAAA-MM-JJ. */
  workoutDay: string;
  /** Identifiant de la séance planifiée chez la plateforme, quand la sortie la réalise. */
  workoutKey?: string;
}

/** 20 Mo de FIT au plus (limite de TrainingPeaks), soit environ 27 millions de caractères en base64. Une heure de sortie : 100 Ko. */
export const MAX_FIT_BASE64 = 27_000_000;

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const FILE_NAME = /^[\w.-]{1,120}\.fit$/i;

function validDay(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Lit et vérifie le corps ; rend le code d'erreur à renvoyer s'il ne convient pas. */
export async function readActivityUpload(req: Request): Promise<ActivityUploadBody | { error: 'invalid_activity' | 'activity_too_large' }> {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const { fit, fileName, workoutDay, workoutKey } = body;
  if (typeof fit === 'string' && fit.length > MAX_FIT_BASE64) return { error: 'activity_too_large' };
  if (typeof fit !== 'string' || fit.length < 16 || fit.length % 4 !== 0 || !BASE64.test(fit)) return { error: 'invalid_activity' };
  if (typeof fileName !== 'string' || !FILE_NAME.test(fileName) || !validDay(workoutDay)) return { error: 'invalid_activity' };
  if (workoutKey !== undefined && (typeof workoutKey !== 'string' || !/^[\w-]{1,64}$/.test(workoutKey))) return { error: 'invalid_activity' };
  return { fit, fileName, workoutDay, ...(workoutKey ? { workoutKey } : {}) };
}

/** Le fichier lui-même, pour une plateforme qui le veut en multipart (Final Surge). */
export function fitBytes(base64: string): Uint8Array<ArrayBuffer> {
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}
