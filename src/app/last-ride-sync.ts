import type { SavedRide } from '../domain/progress/last-ride';
import { LOG_PLATFORMS, type LogPlatformId } from '../domain/workout/log-platforms';
import type { PlatformOutcome, RideExport, StravaOutcome } from './ride-export';

/** Un service qui reçoit une sortie. */
export type Destination = 'strava' | LogPlatformId;

/** Ce qu'un service a répondu à la synchronisation d'une sortie sauvegardée. */
export interface SavedSend {
  to: Destination;
  outcome: StravaOutcome | PlatformOutcome;
}

/** Ce que la synchronisation demande à l'export. */
export type SavedSender = Pick<RideExport, 'strava' | 'platform' | 'sendSavedToStrava' | 'sendSavedToPlatform'>;

/** Où la synchronisation envoie une sortie sauvegardée : les services reliés ; à défaut, Strava, à connecter au passage. */
export function savedTargets(exporter: Pick<SavedSender, 'strava' | 'platform'>): Destination[] {
  const logs = LOG_PLATFORMS.filter((id) => exporter.platform(id) === 'ready');
  const strava = exporter.strava();
  return strava === 'ready' || (strava !== 'none' && !logs.length) ? ['strava', ...logs] : logs;
}

/**
 * Synchronise une sortie sauvegardée : elle repart partout où `savedTargets` dit. Strava d'abord, et à appeler dans le
 * geste : sa fenêtre de connexion s'ouvre avant tout `await`. Un échec n'arrête pas les autres.
 */
export async function sendSavedEverywhere(exporter: SavedSender, ride: SavedRide): Promise<SavedSend[]> {
  const sent: SavedSend[] = [];
  for (const to of savedTargets(exporter)) {
    const outcome = to === 'strava' ? await exporter.sendSavedToStrava(ride) : await exporter.sendSavedToPlatform(to, ride);
    sent.push({ to, outcome });
  }
  return sent;
}
