import { CSRF_HEADER } from '../../shared/protocol/csrf';
import type { WorkoutSource } from '../../domain/workout/library';
import type { LogPlatformId } from '../../domain/workout/log-platforms';
import { toBase64 } from '../../shared/util/base64';
import { integrationError } from './integration-error';

/** Les plateformes qui reçoivent une sortie par renvoi de séance. intervals.icu et Nolio n'en font pas partie : la sortie y part par le récapitulatif (app/ride-export.ts, `sendEverywhere`). */
export type ActivityProvider = Exclude<WorkoutSource['provider'], LogPlatformId>;

/** Le nom que voit le cycliste. */
export const PROVIDER_LABEL: Record<ActivityProvider, string> = { trainingpeaks: 'TrainingPeaks', 'final-surge': 'Final Surge' };

export interface ActivityUpload {
  bytes: Uint8Array;
  fileName: string;
  /** Jour de la sortie chez le cycliste, AAAA-MM-JJ. */
  workoutDay: string;
  /** Séance planifiée que la sortie réalise (TrainingPeaks y pose le fichier). */
  workoutKey?: string;
}

/**
 * Renvoie une sortie terminée à la plateforme d'où vient sa séance. Le Worker s'y connecte avec les identifiants gardés
 * chiffrés (src/server/trainingpeaks.ts, final-surge.ts) : la page n'envoie que le fichier. `attached` : le fichier s'est
 * posé sur la séance planifiée elle-même.
 */
export async function sendActivity(provider: ActivityProvider, upload: ActivityUpload): Promise<{ attached: boolean }> {
  const response = await fetch(`/api/integrations/${provider}/activity`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', [CSRF_HEADER]: '1' },
    body: JSON.stringify({
      fit: toBase64(upload.bytes),
      fileName: upload.fileName,
      workoutDay: upload.workoutDay,
      ...(upload.workoutKey ? { workoutKey: upload.workoutKey } : {}),
    }),
  });
  const payload = (await response.json().catch(() => ({}))) as { error?: string; attached?: boolean };
  if (!response.ok) throw integrationError(payload.error, response.status, PROVIDER_LABEL[provider]);
  return { attached: !!payload.attached };
}
