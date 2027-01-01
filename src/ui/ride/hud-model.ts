import { locale, tr } from '../../shared/i18n/tr';
import type { Course, LiftState } from '../../domain/course/course';
import type { JunctionOption } from '../../domain/sim/journey';
import { targetWatts, type Target, type WorkoutStep } from '../../domain/workout/model';
import { zoneOf, type Zone } from '../../domain/workout/profile';
import { ZONES } from '../../domain/workout/zones';
import { PACE_ZONES } from '../../domain/run/pace-zones';
import { formatPace, speedFromPace } from '../../domain/run/pace';
import { STEP_LABEL } from '../../domain/workout/model';
import { formatDistance } from '../../domain/workout/scale';
import type { WorkoutState } from '../../domain/workout/runner';

/** Un palier tel que la liste « À suivre » l'affiche. */
export interface UpcomingStep {
  /** Watts au début et à la fin du palier (égaux hors rampe), absents sur un palier libre. */
  fromW?: number;
  toW?: number;
  durationS: number;
  /** Zone au début et à la fin du palier, `free` sur un palier libre. */
  zoneFrom: Zone;
  zoneTo: Zone;
  /** A fixed interval to follow manually, not a ramp. */
  targetRange?: boolean;
  cadenceRpm?: number;
  cadenceRpmTo?: number;
  /** Course à pied : le palier se court à la distance, en m. */
  distanceM?: number;
}

export type UpcomingItem =
  | { kind: 'step'; step: UpcomingStep }
  | {
      kind: 'series';
      /** Les deux paliers qui alternent, dans l'ordre de la séance (l'effort d'abord, en général). */
      steps: [UpcomingStep, UpcomingStep];
      /** Lequel des deux arrive, quand la série est en tête de liste. */
      nextIs?: 0 | 1;
      /** Répétition en cours ou sur le point de commencer, et nombre total de répétitions. */
      rep: number;
      reps: number;
    };

/** Série d'intervalles : paliers `start` à `end` (inclus), deux paliers A et B qui alternent, A répété `reps` fois. */
export interface Series {
  start: number;
  end: number;
  reps: number;
}

const sameTarget = (a: Target, b: Target) =>
  a.kind === b.kind && (a.kind === 'free' || (b.kind !== 'free' && a.from === b.from && a.to === b.to));
const sameStep = (a: WorkoutStep, b: WorkoutStep) =>
  a.kind === b.kind && a.durationS === b.durationS && a.distanceM === b.distanceM && a.cadenceRpm === b.cadenceRpm && a.cadenceRpmTo === b.cadenceRpmTo && a.targetRange === b.targetRange && sameTarget(a.target, b.target);

/** Séries d'une séance : A, B, A… avec A et B différents et A au moins deux fois. Un palier qui rompt l'alternance clôt la série. */
export function findSeries(steps: readonly WorkoutStep[]): Series[] {
  const out: Series[] = [];
  let i = 0;
  while (i + 2 < steps.length) {
    const a = steps[i]!;
    const b = steps[i + 1]!;
    if (!sameStep(a, b) && sameStep(steps[i + 2]!, a)) {
      let end = i + 2;
      while (end + 1 < steps.length && sameStep(steps[end + 1]!, (end + 1 - i) % 2 === 0 ? a : b)) end++;
      out.push({ start: i, end, reps: Math.floor((end - i) / 2) + 1 });
      i = end + 1;
    } else i++;
  }
  return out;
}

/** Répétition à laquelle appartient le palier `i` (A ou B), si ce palier fait partie d'une série. */
export function repetitionAt(series: readonly Series[], i: number): { rep: number; reps: number } | undefined {
  const s = series.find((x) => x.start <= i && i <= x.end);
  return s && { rep: Math.floor((i - s.start) / 2) + 1, reps: s.reps };
}

type ZoneFn = (fraction: number) => Exclude<Zone, 'free'>;

function upcomingStep(step: WorkoutStep, ftpW: number, intensity: number, zoneFn: ZoneFn = zoneOf): UpcomingStep {
  const fromW = step.targetRange && step.target.kind !== 'free'
    ? Math.round((step.target.kind === 'ftp' ? step.target.from * ftpW : step.target.from) * intensity)
    : targetWatts(step, 0, ftpW, intensity);
  const toW = step.targetRange && step.target.kind !== 'free'
    ? Math.round((step.target.kind === 'ftp' ? step.target.to * ftpW : step.target.to) * intensity)
    : targetWatts(step, step.durationS, ftpW, intensity);
  const zone = (w: number | undefined): Zone => (w === undefined ? 'free' : zoneFn(w / ftpW));
  return { fromW, toW, durationS: step.durationS, ...(step.distanceM !== undefined ? { distanceM: step.distanceM } : {}), zoneFrom: zone(fromW), zoneTo: zone(toW), ...(step.targetRange ? { targetRange: true } : {}), ...(step.cadenceRpm !== undefined ? { cadenceRpm: step.cadenceRpm } : {}), ...(step.cadenceRpmTo !== undefined ? { cadenceRpmTo: step.cadenceRpmTo } : {}) };
}

/**
 * Liste « À suivre » du HUD : au plus `max` éléments après le palier `stepIndex`, une série d'intervalles comptant pour un
 * (ses deux paliers une seule fois, avec le numéro de répétition). Un dernier palier isolé d'une série s'affiche seul.
 * `rest` : paliers de la séance qui viennent après la liste.
 */
export function upcoming(
  steps: readonly WorkoutStep[],
  series: readonly Series[],
  stepIndex: number,
  ftpW: number,
  intensity = 1,
  max = 4,
  /** Zones de la séance : de puissance (par défaut), ou d'allure pour une séance de course. */
  zoneFn: ZoneFn = zoneOf,
): { items: UpcomingItem[]; rest: number } {
  const items: UpcomingItem[] = [];
  let j = stepIndex + 1;
  while (j < steps.length && items.length < max) {
    const s = series.find((x) => x.start <= j && j <= x.end);
    if (s && s.end > j) {
      const onA = (j - s.start) % 2 === 0;
      items.push({
        kind: 'series',
        steps: [upcomingStep(steps[s.start]!, ftpW, intensity, zoneFn), upcomingStep(steps[s.start + 1]!, ftpW, intensity, zoneFn)],
        nextIs: items.length === 0 ? (onA ? 0 : 1) : undefined,
        rep: Math.floor((j - s.start - (onA ? 0 : 1)) / 2) + 1,
        reps: s.reps,
      });
      j = s.end + 1;
    } else {
      items.push({ kind: 'step', step: upcomingStep(steps[j]!, ftpW, intensity, zoneFn) });
      j++;
    }
  }
  return { items, rest: steps.length - j };
}

/** Montée minimale pour qu'un haut compte comme un sommet, et descente qui le confirme, en m. */
const SUMMIT_MIN_RISE_M = 8;
const SUMMIT_DROP_M = 2;

/**
 * Distance jusqu'au prochain sommet en avant sur le parcours (le trajet par défaut sur un réseau), `undefined` s'il n'y en
 * a pas dans les `horizonM` m. Un sommet est un haut atteint après au moins 8 m de montée, que 2 m de descente confirment.
 */
export function nextSummitM(course: Course, fromM: number, horizonM = 8000, stepM = 20): number | undefined {
  let valley = course.altitudeAt(fromM);
  let peak = valley;
  let peakAt = fromM;
  for (let d = fromM + stepM; d <= fromM + horizonM; d += stepM) {
    const a = course.altitudeAt(d);
    if (a < valley) {
      valley = peak = a;
      peakAt = d;
    } else if (a > peak) {
      peak = a;
      peakAt = d;
    }
    if (peak - valley >= SUMMIT_MIN_RISE_M && peak - a >= SUMMIT_DROP_M) return peakAt - fromM;
  }
  return undefined;
}

/** Fenêtre du profil d'altitude : derrière et devant le cycliste, en m. */
export const PROFILE_BEHIND_M = 400;
export const PROFILE_SPAN_M = 3000;
/** Plus petite hauteur d'altitude représentée par l'encart, en m : un plat y reste plat. */
export const PROFILE_MIN_RANGE_M = 40;

/**
 * Profil d'altitude d'une fenêtre de `spanM` m dont le cycliste occupe la position `behindM`, dans un repère `width` × `height`
 * (y vers le bas, 3 px de marge en haut et en bas). Au départ, la fenêtre ne recule pas avant 0.
 */
export function profileWindow(
  course: Course,
  fromM: number,
  width: number,
  height: number,
  spanM = PROFILE_SPAN_M,
  behindM = PROFILE_BEHIND_M,
  stepM = 20,
) {
  const startM = Math.max(0, fromM - behindM);
  const pts: [number, number][] = [];
  for (let d = startM; d <= startM + spanM + 1e-6; d += stepM) pts.push([d, course.altitudeAt(d)]);
  const alts = pts.map((p) => p[1]);
  const min = Math.min(...alts);
  // Échelle verticale d'au moins `PROFILE_MIN_RANGE_M` : sans elle, un plat (la piste d'un vélodrome, où l'écart n'est
  // qu'un bruit de calcul ; la Rive du lac, quelques mètres) s'étirait sur toute la hauteur en dents de scie.
  const range = Math.max(Math.max(...alts) - min, PROFILE_MIN_RANGE_M);
  const x = (d: number) => ((d - startM) / spanM) * width;
  const y = (alt: number) => height - 3 - ((alt - min) / range) * (height - 6);
  const line = pts.map(([d, a], i) => `${i ? 'L' : 'M'}${x(d).toFixed(1)} ${y(a).toFixed(1)}`).join(' ');
  return { line, area: `${line} L${width} ${height} L0 ${height} Z`, x, y, startM, endM: startM + spanM };
}

/** En séance, écart à la cible en dessous duquel le repère de la barre de zones ne bouge pas, en W. */
const MARK_DEAD_BAND_W = 3;

/** Puissance où placer le repère de la barre de zones : calé sur la cible tant que l'écart est infime, pour qu'il ne tremble pas. */
export function markPowerW(powerW: number, targetW: number | undefined): number {
  return targetW !== undefined && Math.abs(powerW - targetW) < MARK_DEAD_BAND_W ? targetW : powerW;
}

/** « Z3 · Tempo » pour une puissance et une FTP données. */
export function zoneLabel(powerW: number, ftpW: number): { id: string; label: string } {
  const id = zoneOf(powerW / ftpW);
  const n = id.slice(1);
  return { id, label: `Z${n} · ${ZONES.find((z) => z.id === id)!.name}` };
}

const nf1 = new Intl.NumberFormat(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** Un chiffre après la virgule, écrit comme dans la langue de la page : 18,4 en français. */
/**
 * Place sur la barre de zones (graduée en fractions de FTP) d'une vitesse rapportée au seuil : chaque zone d'allure se
 * reporte sur la zone de puissance de même rang, pour que le repère tombe dans la bonne couleur.
 */
export function paceOnZoneBar(thresholdRatio: number): number {
  const r = Math.max(0, thresholdRatio);
  let i = 0;
  while (i < PACE_ZONES.length - 1 && r >= PACE_ZONES[i + 1]!.from) i++;
  const from = PACE_ZONES[i]!.from;
  const to = PACE_ZONES[i + 1]?.from ?? from + 0.1;
  const barFrom = ZONES[i]!.from;
  const barTo = ZONES[i + 1]?.from ?? barFrom + 0.15;
  return barFrom + ((r - from) / (to - from)) * (barTo - barFrom);
}

export const fmt1 = (v: number) => nf1.format(v);
/** Signe toujours affiché, vrai signe moins : +4,2 ou −3. */
export const signed = (v: number, digits: 0 | 1 = 0) => {
  const abs = digits ? nf1.format(Math.abs(v)) : String(Math.round(Math.abs(v)));
  const zero = abs === '0' || abs === '0,0';
  return `${v < 0 && !zero ? '−' : '+'}${abs}`;
};

/**
 * Flèche selon l'écart de cap : tout droit, en biais (25 à 65°), à angle droit (65 à 115°), en épingle (au-delà).
 * Deux routes qui tournent du même côté ne se confondent pas.
 */
export function turnArrow(turnDeg: number): string {
  const a = Math.abs(turnDeg);
  const right = turnDeg > 0;
  if (a < 25) return '↑';
  if (a < 65) return right ? '↗' : '↖';
  if (a < 115) return right ? '→' : '←';
  return right ? '↘' : '↙';
}

/**
 * Flèche, nom et résumé d'une route qui part d'un carrefour : « Le Col · 6,4 km · +5,6 % · +357 m ». `base` est le résumé
 * sans la montée, `climb` la montée seule (vide sous 10 m) : le téléphone n'affiche que `base`, la carte de l'encart
 * porte la montée.
 */
export function junctionLabel(o: JunctionOption): { arrow: string; name: string; meta: string; base: string; climb: string } {
  const climb = o.climbM >= 10 ? ` · +${Math.round(o.climbM)} m` : '';
  const base = o.cableS ? tr('sans pédaler · {cableS} s', { cableS: o.cableS }) : `${fmt1(o.lengthM / 1000)} km · ${signed(o.avgGradePct, 1)} %`;
  return { arrow: turnArrow(o.turnDeg), name: o.name, meta: base + climb, base, climb };
}

/**
 * Textes du bas du HUD dans un ascenseur : l'altitude à la place de la pente (nulle dans la cabine), le trajet de
 * l'ascenseur à la place du nom du parcours, et le temps qui reste avant l'arrivée (arrondi à la seconde au-dessus,
 * jamais « 0 s » tant que la cabine bouge).
 */
export function liftBanner(lift: LiftState): { label: string; value: string; unit: string; info: string; right: string } {
  const left = Math.max(1, Math.ceil((1 - lift.progress) * lift.durationS - 1e-9));
  return {
    label: 'Altitude',
    value: String(Math.round(lift.altitudeM + (lift.datumM ?? 0))),
    unit: 'm',
    info: `${lift.name} · ${Math.round(lift.fromAltitudeM + (lift.datumM ?? 0))} → ${Math.round(lift.toAltitudeM + (lift.datumM ?? 0))} m`,
    right: tr('{toName} dans {left} s', { toName: lift.toName, left }),
  };
}

/** Vitesse en km/h, au dixième : « 12,6 km/h », la vitesse que l'on règle sur un tapis. */
export const kmh = (speedMs: number) => `${nf1.format(speedMs * 3.6)} km/h`;

/** Allure d'une vitesse en m/s : « 4:46 ». */
export const paceOf = (speedMs: number) => formatPace(1000 / Math.max(0.3, speedMs));

/** À l'approche d'un changement de palier, le coureur est prévenu (en s, ou en m sur un palier à la distance). */
export const RUN_CUE_S = 15;
export const RUN_CUE_M = 50;

/**
 * Séance de course : l'annonce du palier suivant, juste avant qu'il commence. Le coureur règle sa bande lui-même :
 * « Dans 12 s : Récupération. Ralentis la bande à 8,4 km/h. » (« Dans 40 m » sur un palier à la distance). Rien en dehors
 * des dernières secondes du palier, sur le dernier palier, ou quand la vitesse ne change pas.
 */
export function runCue(s: WorkoutState): string | undefined {
  if (s.done || !s.next) return undefined;
  const byDistance = s.stepRemainingM !== undefined;
  const soon = byDistance ? s.stepRemainingM! <= RUN_CUE_M : s.stepRemainingS <= RUN_CUE_S;
  if (!soon) return undefined;
  const when = byDistance ? tr('Dans {n} m', { n: Math.max(0, Math.round(s.stepRemainingM!)) }) : tr('Dans {n} s', { n: Math.max(0, Math.ceil(s.stepRemainingS)) });
  const what = STEP_LABEL[s.next.kind];
  const to = s.nextTargetSpeedMs;
  if (to === undefined) return tr('{when} : {what}, à ton allure.', { when, what });
  const from = s.targetSpeedMs;
  const speed = { when, what, to: kmh(to) };
  if (from === undefined || Math.abs(to - from) < 0.03) return tr('{when} : {what}. Garde la bande à {to}.', speed);
  return to > from ? tr('{when} : {what}. Accélère la bande à {to}.', speed) : tr('{when} : {what}. Ralentis la bande à {to}.', speed);
}

/**
 * Séance de course : le décompte du palier en cours. Au temps : le temps restant ; à la distance : les mètres restants,
 * et le temps estimé à l'allure visée.
 */
export function runStepLeft(s: WorkoutState): { left: string; done: string } {
  if (s.stepRemainingM !== undefined && s.stepDistanceM !== undefined) {
    const done = s.stepDistanceM - s.stepRemainingM;
    return { left: `${Math.ceil(s.stepRemainingM)} m`, done: `${Math.floor(done)} / ${formatDistance(s.stepDistanceM)} · ≈ ${formatDuration(s.stepRemainingS)}` };
  }
  return { left: formatDuration(s.stepRemainingS), done: `${formatDuration(s.stepElapsedS)} / ${formatDuration(s.step.durationS)}` };
}

/** Écart d'allure, en s/km : positif quand le coureur est plus lent que la cible. */
export function paceGapS(paceSPerKm: number | undefined, targetSpeedMs: number | undefined): number | undefined {
  if (paceSPerKm === undefined || targetSpeedMs === undefined || targetSpeedMs <= 0) return undefined;
  return paceSPerKm - 1000 / targetSpeedMs;
}

/** Durée « 1:48 » (ou « 1:02:05 »), arrondie à la seconde. */
function formatDuration(totalS: number): string {
  const t = Math.max(0, Math.round(totalS));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** Vitesse au seuil en m/s, pour une allure au seuil en s/km. */
export const thresholdSpeedMs = (thresholdPaceSPerKm: number) => speedFromPace(thresholdPaceSPerKm);
