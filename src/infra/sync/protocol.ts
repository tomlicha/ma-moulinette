/**
 * Synchronisation des données du coureur avec son compte : ce que la page et le serveur échangent sur `/api/sync`.
 * Commun aux deux côtés : la page n'envoie que ce que le serveur acceptera, et relit avec les mêmes règles ce qu'il rend.
 *
 * Chaque donnée est un élément (`SyncItem`) : un réglage (FTP, masse), une séance ou un bloc de « Mes blocs ».
 * Règle de fusion : **la modification la plus récente gagne**, élément par élément (`updatedAt`, horloge de l'appareil
 * qui l'a faite). Une suppression est un élément sans contenu (`body: null`), gardée pour que les autres appareils
 * l'apprennent. Spécification : docs/design/compte.md, section « Données synchronisées ».
 */
import { checkWardrobe } from '../../domain/progress/wardrobe/saved';
import { FTP_LIMITS, THRESHOLD_PACE_LIMITS, MASS_LIMITS, RUN_CALIBRATION_LIMITS } from '../../domain/sim/rider-limits';
import { WORKOUT_PROVIDERS } from '../../domain/workout/library';

export const SYNC_PATH = '/api/sync';

export const SYNC_KINDS = ['setting', 'workout', 'block'] as const;
export type SyncKind = (typeof SYNC_KINDS)[number];

export const SYNC_SETTINGS = { ftp: FTP_LIMITS, mass: MASS_LIMITS, 'run-pace': THRESHOLD_PACE_LIMITS, 'run-calibration': RUN_CALIBRATION_LIMITS } as const;
export type SyncSetting = keyof typeof SYNC_SETTINGS;

export const SYNC_TEXT_SETTINGS = ['whatsnew-announced', 'whatsnew-read'] as const;
export type SyncTextSetting = (typeof SYNC_TEXT_SETTINGS)[number];

export interface SyncItem {
  kind: SyncKind;
  id: string;
  body: unknown;
  updatedAt: number;
}

export interface SyncRequest {
  since: number;
  changes: SyncItem[];
}

export interface SyncResponse {
  rev: number;
  more: boolean;
  items: SyncItem[];
  rejected: string[];
  /** Heure du serveur, millisecondes epoch : l'appareil en garde la date de sa dernière synchronisation. */
  at?: number;
}

export const SYNC_LIMITS = {
  changesPerRequest: 100,
  itemsPerPage: 200,
  bodyChars: 32_000,
  itemsPerUser: 1000,
  requestChars: 4_000_000,
} as const;

export const keyOf = (i: Pick<SyncItem, 'kind' | 'id'>) => `${i.kind}/${i.id}`;

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown, max: number, min = 0) => typeof v === 'string' && v.length >= min && v.length <= max;
const isBlocks = (v: unknown, min: number) =>
  Array.isArray(v) && v.length >= min && v.length <= 500 && v.every((b) => isObject(b) && typeof b.type === 'string');

/** Sport d'une séance ou d'un bloc : absent (vélo) ou « run ». */
const isSport = (v: unknown) => v === undefined || v === 'run';

function isWorkoutSource(value: unknown): boolean {
  if (!isObject(value) || !(WORKOUT_PROVIDERS as readonly unknown[]).includes(value.provider)) return false;
  const externalId = value.externalId;
  if (typeof externalId !== 'string' || externalId.length < 1 || externalId.length > 128) return false;
  const scheduledAt = value.scheduledAt;
  if (scheduledAt === undefined) return true;
  if (typeof scheduledAt !== 'string' || scheduledAt.length < 1 || scheduledAt.length > 32) return false;
  return /^\d{4}-\d{2}-\d{2}/.test(scheduledAt);
}

const isDay = (v: unknown) => v === undefined || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v));

/** Où en est une séance planifiée (src/domain/workout/schedule.ts). */
function isPlanProgress(value: unknown): boolean {
  if (!isObject(value) || !isDay(value.doneOn) || !isDay(value.restoredOn)) return false;
  const s = value.stoppedAtS;
  return s === undefined || (typeof s === 'number' && s >= 0 && s <= 86_400);
}

function isBody(kind: SyncKind, id: string, body: unknown): boolean {
  switch (kind) {
    case 'setting': {
      if (id === 'wardrobe') return checkWardrobe(body) !== undefined;
      if ((SYNC_TEXT_SETTINGS as readonly string[]).includes(id)) return typeof body === 'string' && ID.test(body);
      if (!Object.hasOwn(SYNC_SETTINGS, id)) return false;
      const limits = SYNC_SETTINGS[id as SyncSetting];
      return typeof body === 'number' && body >= limits.min && body <= limits.max;
    }
    case 'workout':
      return isObject(body) && isText(body.name, 200, 1) &&
        (body.description === undefined || isText(body.description, 4000)) &&
        isBlocks(body.blocks, 0) && isSport(body.sport) &&
        (body.source === undefined || isWorkoutSource(body.source)) &&
        (body.progress === undefined || isPlanProgress(body.progress));
    case 'block':
      return isObject(body) && isText(body.name, 200, 1) && isBlocks(body.blocks, 1) && isSport(body.sport);
  }
}

/** L'élément tel qu'il doit être échangé, ou `undefined` s'il est invalide. */
export function checkItem(raw: unknown): SyncItem | undefined {
  if (!isObject(raw)) return undefined;
  const { kind, id, body, updatedAt } = raw;
  if (typeof kind !== 'string' || !(SYNC_KINDS as readonly string[]).includes(kind)) return undefined;
  if (typeof id !== 'string' || !ID.test(id)) return undefined;
  if (typeof updatedAt !== 'number' || !Number.isSafeInteger(updatedAt) || updatedAt < 0) return undefined;
  if (body !== null) {
    if (!isBody(kind as SyncKind, id, body)) return undefined;
    if (JSON.stringify(body).length > SYNC_LIMITS.bodyChars) return undefined;
  }
  return { kind: kind as SyncKind, id, body, updatedAt };
}
