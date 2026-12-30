import { segmentById, segmentLengthM } from './catalog';
import { splitCount } from './timer';

/** Un effort envoyé au serveur. `ageMs` : depuis son arrivée, pour que le serveur le date avec sa propre horloge. */
export interface EffortUpload {
  id: string;
  segmentId: string;
  rideId?: string;
  durationMs: number;
  splitsMs: number[];
  avgPowerW: number;
  massKg: number;
  ageMs: number;
}

/** Le tour de Mont-Tremblant (91 km) se roule aussi tranquillement. */
const MAX_MS = 12 * 3_600_000;
const MAX_AGE_MS = 30 * 86_400_000;
const MAX_SPEED_MPS = 35;
/** Puissance par kilo au-delà de laquelle personne ne roule, selon la durée. */
const perKgLimit = (ms: number) => (ms < 60_000 ? 25 : ms < 300_000 ? 12 : ms < 1_200_000 ? 8 : 7);

const id = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;
const num = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

/** L'effort s'il est plausible, réduit à ses champs ; sinon rien. */
export function checkEffort(raw: unknown): EffortUpload | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const e = raw as Record<string, unknown>;
  const segment = id(e.segmentId) ? segmentById(e.segmentId) : undefined;
  if (!segment || !id(e.id) || (e.rideId !== undefined && !id(e.rideId))) return undefined;
  const lengthM = segmentLengthM(segment);
  const { durationMs, splitsMs, avgPowerW, massKg, ageMs } = e;
  if (!num(durationMs, (lengthM / MAX_SPEED_MPS) * 1000, MAX_MS)) return undefined;
  if (!num(massKg, 30, 200) || !num(ageMs, 0, MAX_AGE_MS) || !num(avgPowerW, 0, perKgLimit(durationMs) * massKg)) return undefined;
  if (!Array.isArray(splitsMs) || splitsMs.length !== splitCount(lengthM) || splitsMs.at(-1) !== durationMs) return undefined;
  if (!splitsMs.every((v, i) => num(v, 1, durationMs) && (i === 0 || v > (splitsMs[i - 1] as number)))) return undefined;
  return { id: e.id, segmentId: segment.id, ...(e.rideId !== undefined && { rideId: e.rideId as string }), durationMs, splitsMs: splitsMs as number[], avgPowerW, massKg, ageMs };
}
