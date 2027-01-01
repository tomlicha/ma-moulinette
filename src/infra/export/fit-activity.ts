import { tr } from '../../shared/i18n/tr';
import { Encoder, Profile, type Mesg } from '@garmin/fitsdk';
import { recordedClimbM } from '../../domain/sim/climb-counter';
import type { Pause, Recording, Sample } from './recorder';

/** Numéros de message du profil FIT ; le typage du SDK est un `Record<string, number>`. */
const MESG = Profile.MesgNum as { [name: string]: number };
const num = (name: string): number => {
  const n = MESG[name];
  if (n === undefined) throw new Error(`Message FIT inconnu : ${name}`);
  return n;
};

/** Le SDK type chaque message par son interface ; on passe par le type de base `Mesg` pour des champs en camelCase du profil. */
const write = (enc: Encoder, name: string, fields: object) => void enc.onMesg(num(name), fields as Mesg);

/** Le FIT compte les angles en semicercles : 2³¹ pour 180°. */
const semicircles = (deg: number) => Math.round((deg * 2 ** 31) / 180);

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(x)));

interface Summary {
  avgPower?: number;
  maxPower?: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  avgCadence?: number;
  maxCadence?: number;
  avgSpeed?: number;
  maxSpeed?: number;
  totalDistance?: number;
  totalAscent?: number;
  /** Travail mécanique en joules. */
  totalWork?: number;
  /** Course à pied : énergie dépensée selon le modèle du coureur, en kcal. */
  totalCalories?: number;
}

function stats(values: number[]): { avg: number; max: number } | undefined {
  if (!values.length) return undefined;
  return { avg: values.reduce((a, b) => a + b, 0) / values.length, max: Math.max(...values) };
}

const defined = (xs: (number | undefined)[]) => xs.filter((x): x is number => x !== undefined);

/**
 * Cadence au sens du FIT : tours par minute à vélo, foulées par minute en course (la moitié des pas, comme les montres).
 * La partie décimale d'une foulée va dans `fractionalCadence`.
 */
const fitCadence = (s: Sample, run: boolean) => (run ? (s.cadenceSpm !== undefined ? s.cadenceSpm / 2 : undefined) : s.cadenceRpm);

function summarize(samples: Sample[], timerS: number, run: boolean): Summary {
  const power = stats(defined(samples.map((s) => s.powerW)));
  const hr = stats(defined(samples.map((s) => s.heartRateBpm)));
  const cadence = stats(defined(samples.map((s) => fitCadence(s, run))).filter((c) => c > 0));
  const speed = stats(defined(samples.map((s) => s.speedMs)));
  const distances = defined(samples.map((s) => s.distanceM));
  const alts = defined(samples.map((s) => s.altitudeM));

  const totalDistance = distances.length ? Math.max(...distances) - Math.min(...distances) : undefined;
  return {
    avgPower: power?.avg,
    maxPower: power?.max,
    avgHeartRate: hr?.avg,
    maxHeartRate: hr?.max,
    avgCadence: cadence?.avg,
    maxCadence: cadence?.max,
    // Vitesse moyenne sur le temps de pédalage, plus fiable que la moyenne des échantillons après des pauses.
    avgSpeed: totalDistance !== undefined && timerS > 0 ? totalDistance / timerS : speed?.avg,
    maxSpeed: speed?.max,
    totalDistance,
    totalAscent: alts.length ? recordedClimbM(samples) : undefined,
    totalWork: power ? defined(samples.map((s) => s.powerW)).reduce((a, b) => a + b, 0) : undefined, // 1 échantillon = 1 s
    totalCalories: run ? Math.max(0, ...defined(samples.map((s) => s.energyKcal))) : undefined,
  };
}

/** Trou sans palier assez court pour n'être qu'un retard de la consigne. */
const LATE_STEP_S = 3;

/** Un tour du fichier : des échantillons consécutifs d'un même palier de séance (ou hors séance). */
interface Lap {
  samples: Sample[];
  startMs: number;
  endMs: number;
}

/**
 * Découpe la sortie en tours : un nouveau à chaque changement de palier de séance, y compris quand la séance finit et que
 * la sortie continue. Sans séance, un seul tour. Les tours se suivent sans trou, du départ à l'arrivée.
 */
function splitLaps({ samples, startMs, endMs }: Recording): Lap[] {
  const steps = samples.map((s) => s.stepIndex);
  // Au départ et à la reprise d'une pause, quelques secondes peuvent précéder la consigne : elles vont au palier qui suit.
  for (let from = 0; from < steps.length; from++) {
    if (steps[from] !== undefined) continue;
    let to = from;
    while (to < steps.length && steps[to] === undefined) to++;
    if (to < steps.length && to - from <= LATE_STEP_S) steps.fill(steps[to], from, to);
    from = to;
  }
  const firsts = samples.map((_, i) => i).filter((i) => i === 0 || steps[i] !== steps[i - 1]);
  return firsts.map((from, k) => {
    const to = firsts[k + 1] ?? samples.length;
    return { samples: samples.slice(from, to), startMs: k ? samples[from]!.t : startMs, endMs: samples[to]?.t ?? endMs };
  });
}

/** Temps de chronomètre d'une tranche : sa durée moins les pauses qui la recoupent. */
function timerS({ startMs, endMs }: Lap, pauses: Pause[]): number {
  const paused = pauses.reduce((sum, p) => sum + Math.max(0, Math.min(p.toMs, endMs) - Math.max(p.fromMs, startMs)), 0);
  return Math.max(0, (endMs - startMs - paused) / 1000);
}

/**
 * Résumé d'un tour. La distance, le dénivelé et l'énergie comptent depuis le dernier échantillon du tour précédent :
 * la somme des tours redonne ainsi la session.
 */
function lapSummary(lap: Lap, previous: Sample | undefined, seconds: number, run: boolean): Summary {
  const own = summarize(lap.samples, seconds, run);
  if (!previous) return own;
  const joined = summarize([previous, ...lap.samples], seconds, run);
  return {
    ...own,
    totalDistance: joined.totalDistance,
    totalAscent: joined.totalAscent,
    avgSpeed: joined.avgSpeed,
    totalCalories: run ? Math.max(0, (own.totalCalories ?? 0) - (previous.energyKcal ?? 0)) : undefined,
  };
}

/** Champs communs au tour et à la session, sans les clés absentes (le SDK n'aime pas `undefined`). */
function summaryFields(sum: Summary) {
  const f: Record<string, number> = {};
  const set = (k: string, v: number | undefined, lo: number, hi: number) => {
    if (v !== undefined) f[k] = clamp(v, lo, hi);
  };
  set('avgPower', sum.avgPower, 0, 65534);
  set('maxPower', sum.maxPower, 0, 65534);
  set('avgHeartRate', sum.avgHeartRate, 0, 254);
  set('maxHeartRate', sum.maxHeartRate, 0, 254);
  set('avgCadence', sum.avgCadence, 0, 254);
  set('maxCadence', sum.maxCadence, 0, 254);
  if (sum.totalDistance !== undefined) f.totalDistance = Math.max(0, sum.totalDistance);
  if (sum.avgSpeed !== undefined) f.enhancedAvgSpeed = Math.max(0, sum.avgSpeed);
  if (sum.maxSpeed !== undefined) f.enhancedMaxSpeed = Math.max(0, sum.maxSpeed);
  set('totalAscent', sum.totalAscent, 0, 65534);
  if (sum.totalWork !== undefined) {
    f.totalWork = Math.round(sum.totalWork);
    // Environ 1 kcal par kJ de travail pour un rendement musculaire proche de 24 % : estimation, pas une mesure.
    f.totalCalories = Math.round(sum.totalWork / 1000);
  }
  // Course : l'énergie du modèle du coureur (coût selon la pente), pas le travail mécanique.
  if (sum.totalCalories !== undefined) f.totalCalories = Math.round(sum.totalCalories);
  return f;
}

/**
 * Encode une sortie en fichier FIT Activity, activité virtuelle : cyclisme, ou course à pied si la sortie le dit (Strava
 * en fait alors une « Virtual Run »).
 */
export function encodeActivity(rec: Recording): Uint8Array {
  if (!rec.samples.length) throw new RangeError(tr('Enregistrement vide : rien à encoder'));
  const run = rec.sport === 'run';

  const enc = new Encoder();
  const start = new Date(rec.startMs);
  const end = new Date(rec.endMs);

  write(enc, 'FILE_ID', {
    type: 'activity',
    manufacturer: 'development',
    product: 0,
    serialNumber: rec.startMs % 0xffffffff,
    timeCreated: start,
  });
  write(enc, 'EVENT', { timestamp: start, event: 'timer', eventType: 'start' });

  const pauses = [...rec.pauses].sort((a, b) => a.fromMs - b.fromMs);
  let p = 0;
  for (const s of rec.samples) {
    // Les évènements de pause s'intercalent entre les enregistrements, dans l'ordre du temps.
    while (p < pauses.length && pauses[p]!.fromMs <= s.t) {
      write(enc, 'EVENT', { timestamp: new Date(pauses[p]!.fromMs), event: 'timer', eventType: 'stopAll' });
      write(enc, 'EVENT', { timestamp: new Date(pauses[p]!.toMs), event: 'timer', eventType: 'start' });
      p++;
    }
    const r: Record<string, number | Date> = { timestamp: new Date(s.t) };
    if (s.powerW !== undefined) r.power = clamp(s.powerW, 0, 65534);
    const cadence = fitCadence(s, run);
    if (cadence !== undefined) {
      r.cadence = clamp(Math.floor(cadence), 0, 254);
      if (run) r.fractionalCadence = cadence - Math.floor(cadence);
    }
    if (s.heartRateBpm !== undefined && s.heartRateBpm > 0) r.heartRate = clamp(s.heartRateBpm, 1, 254);
    if (s.speedMs !== undefined) r.enhancedSpeed = Math.max(0, s.speedMs);
    if (s.distanceM !== undefined) r.distance = Math.max(0, s.distanceM);
    if (s.altitudeM !== undefined) r.enhancedAltitude = s.altitudeM;
    if (s.latitudeDeg !== undefined && s.longitudeDeg !== undefined) {
      r.positionLat = semicircles(s.latitudeDeg);
      r.positionLong = semicircles(s.longitudeDeg);
    }
    write(enc, 'RECORD', r);
  }
  write(enc, 'EVENT', { timestamp: end, event: 'timer', eventType: 'stopAll' });

  const sport = { sport: run ? 'running' : 'cycling', subSport: 'virtualActivity' };
  const laps = splitLaps(rec);
  let previous: Sample | undefined;
  laps.forEach((lap, i) => {
    const seconds = timerS(lap, pauses);
    write(enc, 'LAP', {
      messageIndex: i,
      event: 'lap',
      eventType: 'stop',
      lapTrigger: i === laps.length - 1 ? 'sessionEnd' : 'time',
      timestamp: new Date(lap.endMs),
      startTime: new Date(lap.startMs),
      totalElapsedTime: (lap.endMs - lap.startMs) / 1000,
      totalTimerTime: seconds,
      ...sport,
      ...summaryFields(lapSummary(lap, previous, seconds, run)),
    });
    previous = lap.samples.at(-1);
  });
  write(enc, 'SESSION', {
    messageIndex: 0,
    event: 'session',
    eventType: 'stop',
    trigger: 'activityEnd',
    firstLapIndex: 0,
    numLaps: laps.length,
    timestamp: end,
    startTime: start,
    totalElapsedTime: rec.elapsedS,
    totalTimerTime: rec.timerS,
    ...sport,
    ...summaryFields(summarize(rec.samples, rec.timerS, run)),
  });
  write(enc, 'ACTIVITY', {
    timestamp: end,
    totalTimerTime: rec.timerS,
    numSessions: 1,
    type: 'manual',
    event: 'activity',
    eventType: 'stop',
  });
  return enc.close();
}

/** Nom de fichier horodaté, sans caractère interdit sous Windows. */
export function fitFileName(startMs: number): string {
  const d = new Date(startMs);
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `ma-moulinette-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}.fit`;
}
