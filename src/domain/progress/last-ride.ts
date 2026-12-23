/**
 * La dernière sortie gardée avec le compte, pour la retrouver après un export raté : son fichier FIT et de quoi le
 * renvoyer. Commun à la page et au serveur (docs/superpowers/specs/2026-12-23-sauvegarde-derniere-sortie-design.md).
 */
export const LAST_RIDE_PATH = '/api/last-ride';
/** En dessous de ce temps de chronomètre, une sortie ne remplace rien : un essai n'efface pas une vraie sortie. */
export const LAST_RIDE_MIN_S = 120;
/** Une ligne D1 est limitée à 2 Mo ; une heure de sortie pèse environ 100 Ko. */
export const LAST_RIDE_MAX_BYTES = 1_500_000;

export interface LastRideMeta {
  startMs: number;
  endMs: number;
  timerS: number;
  /** Nom et description de l'activité, repris tels quels au nouvel envoi. */
  name: string;
  description: string;
  /** Course à pied. Absent : vélo. */
  sport?: 'run';
}

export interface SavedRide extends LastRideMeta {
  fit: Uint8Array;
}

/** `next` remplace-t-elle `current` ? Un départ plus récent, ou le même départ mené plus loin. */
export function supersedes(next: LastRideMeta, current: LastRideMeta | undefined): boolean {
  return !current || next.startMs > current.startMs || (next.startMs === current.startMs && next.endMs > current.endMs);
}

/** Une horloge d'appareil en avance ferait gagner sa sortie pour toujours : au-delà d'un jour, on refuse. */
const MAX_AHEAD_MS = 86_400_000;

const isNum = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

/** Les champs connus de la sortie, ou `undefined` si elle est invalide. La durée minimale se juge à part. */
export function checkLastRideMeta(raw: unknown, nowMs: number): LastRideMeta | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const { startMs, endMs, timerS, name, description, sport } = raw as Record<string, unknown>;
  if (!isNum(startMs, 0, nowMs + MAX_AHEAD_MS) || !isNum(endMs, startMs + 1, startMs + 7 * MAX_AHEAD_MS)) return undefined;
  if (!isNum(timerS, 0, 7 * 86_400)) return undefined;
  if (typeof name !== 'string' || !name.length || name.length > 200) return undefined;
  if (typeof description !== 'string' || description.length > 500) return undefined;
  if (sport !== undefined && sport !== 'run') return undefined;
  return { startMs, endMs, timerS, name, description, ...(sport ? { sport } : {}) };
}
