import { decimalMark, tr } from '../../shared/i18n/tr';
import { formatPace, parsePace, speedFromPace } from '../run/pace';
import { PACE_ZONES } from '../run/pace-zones';
import type { Sport, WorkoutStep } from './model';
import { zoneOf as powerZoneOf, type Zone } from './profile';
import { ZONES } from './zones';

export interface ScaleZone {
  id: Exclude<Zone, 'free'>;
  name: string;
  /** Borne basse, en fraction de la référence. */
  from: number;
}

/**
 * L'échelle d'une séance : ce que veut dire une fraction (1,05) pour le sport de la séance. À vélo, une part de la FTP,
 * écrite en watts ; en course à pied, une part de la vitesse au seuil, écrite en allure (min/km) et en km/h, la vitesse
 * que l'on règle sur un tapis. Les blocs, les profils et les durées travaillent en fractions ; seul l'affichage passe par ici.
 */
export interface IntensityScale {
  readonly sport: Sport;
  /**
   * La référence en « unités de dessin » : la FTP en W à vélo. En course, une valeur fixe (1000) : les fonctions de profil
   * qui travaillent en watts (`profileShapes`, `targetWatts`) y dessinent alors des fractions, à la même échelle.
   */
  readonly ref: number;
  readonly zones: ScaleZone[];
  zoneOf(fraction: number): Exclude<Zone, 'free'>;
  zoneName(zone: Zone): string;
  /** « 263 W » ou « 4:46 /km ». */
  value(fraction: number): string;
  /** La valeur sans unité : « 263 » ou « 4:46 ». */
  short(fraction: number): string;
  /** L'unité de `short` : « W » ou « /km ». */
  readonly unit: string;
  /** Précision de plus, en course : « 12,6 km/h » ; vide à vélo. */
  extra(fraction: number): string;
  /** Une valeur saisie (« 263 » ou « 4:46 ») en fraction ; `undefined` si elle est illisible. */
  parse(text: string): number | undefined;
  /** « FTP · 263 W » ou « Seuil · 5:00 /km ». */
  readonly refLabel: string;
  /** « de la FTP » ou « de l'allure au seuil » : ce dont un pourcentage est la part. */
  readonly ofRef: string;
  /** Course à pied : l'allure au seuil, en s/km. */
  readonly thresholdPaceSPerKm?: number;
}

const kmh = (speedMs: number) => `${decimalMark((speedMs * 3.6).toFixed(1))} km/h`;

/** Échelle d'une séance à vélo, pour une FTP en W. */
export function rideScale(ftpW: number): IntensityScale {
  const w = (f: number) => Math.round(f * ftpW);
  return {
    sport: 'ride',
    ref: ftpW,
    zones: ZONES,
    zoneOf: powerZoneOf,
    zoneName: (z) => (z === 'free' ? tr('Libre') : ZONES.find((x) => x.id === z)!.name),
    value: (f) => `${w(f)} W`,
    short: (f) => String(w(f)),
    unit: 'W',
    extra: () => '',
    parse: (text) => {
      const v = Number(text.trim().replace(',', '.'));
      return text.trim() !== '' && v > 0 && ftpW > 0 ? v / ftpW : undefined;
    },
    refLabel: `FTP · ${ftpW} W`,
    ofRef: tr('de la FTP'),
  };
}

/** Zone d'allure d'une fraction de la vitesse au seuil (mêmes bornes que `paceZoneOf`). */
export function runZoneOf(fraction: number): Exclude<Zone, 'free'> {
  let zone: Exclude<Zone, 'free'> = 'z1';
  for (const z of PACE_ZONES) if (fraction >= z.from) zone = z.id;
  return zone;
}

/** Unité de dessin des séances de course (voir `IntensityScale.ref`). */
export const RUN_REF = 1000;

/** Échelle d'une séance de course à pied, pour une allure au seuil en s/km. */
export function runScale(thresholdPaceSPerKm: number): IntensityScale {
  const thr = speedFromPace(thresholdPaceSPerKm);
  const pace = (f: number) => (f > 0 ? formatPace(thresholdPaceSPerKm / f) : '–');
  return {
    sport: 'run',
    ref: RUN_REF,
    zones: PACE_ZONES,
    zoneOf: runZoneOf,
    zoneName: (z) => (z === 'free' ? tr('Libre') : PACE_ZONES.find((x) => x.id === z)!.name),
    value: (f) => `${pace(f)} /km`,
    short: pace,
    unit: '/km',
    extra: (f) => kmh(f * thr),
    parse: (text) => {
      const p = parsePace(text);
      return p ? thresholdPaceSPerKm / p : undefined;
    },
    refLabel: tr('Seuil · {thresholdPaceSPerKm} /km', { thresholdPaceSPerKm: formatPace(thresholdPaceSPerKm) }),
    ofRef: tr('de l’allure au seuil'),
    thresholdPaceSPerKm,
  };
}

export const scaleFor = (sport: Sport | undefined, ftpW: number, thresholdPaceSPerKm: number): IntensityScale =>
  sport === 'run' ? runScale(thresholdPaceSPerKm) : rideScale(ftpW);

/** Fraction visée à `t` secondes dans le palier (rampe ou bande au milieu) ; `undefined` sur un palier libre ou en watts. */
export function targetFraction(step: WorkoutStep, t: number): number | undefined {
  const tg = step.target;
  if (tg.kind !== 'ftp') return undefined;
  const k = step.durationS > 0 ? Math.min(1, Math.max(0, t / step.durationS)) : 0;
  return step.targetRange ? (tg.from + tg.to) / 2 : tg.from + (tg.to - tg.from) * k;
}

/**
 * Durée estimée d'une distance courue à `fraction` de la vitesse au seuil, en s (au moins 1 s). C'est la durée que
 * gardent les blocs et les paliers à la distance : elle place le palier sur le profil et dans les décomptes.
 */
export function runDurationS(distanceM: number, fraction: number, thresholdPaceSPerKm: number): number {
  const speed = Math.max(0.3, fraction * speedFromPace(thresholdPaceSPerKm));
  return Math.max(1, Math.round(distanceM / speed));
}

/** Distance d'un palier, comme la dit un coureur : « 400 m », « 1 000 m », « 1,5 km », « 6 km ». */
export function formatDistance(m: number): string {
  const r = Math.round(m);
  if (r < 1000) return `${r} m`;
  if (r === 1000) return '1 000 m';
  const km = Math.round(r / 100) / 10;
  return `${decimalMark(String(km))} km`;
}

/** Pas d'une distance, en m : au bouton +/−, au clavier. */
export const DISTANCE_STEP_M = 100;

/**
 * Distance d'une séance de course, en m : la distance des paliers qui en ont une, et pour les autres leur durée à
 * l'allure visée (un palier libre compte à 80 % de la vitesse au seuil). Une estimation, comme la durée.
 */
export function estimatedDistanceM(steps: readonly WorkoutStep[], thresholdPaceSPerKm: number): number {
  const thr = speedFromPace(thresholdPaceSPerKm);
  let m = 0;
  for (const s of steps) {
    if (s.distanceM !== undefined) m += s.distanceM;
    else m += s.durationS * (targetFraction(s, s.durationS / 2) ?? 0.8) * thr;
  }
  return m;
}

/** « ≈ 8,1 km » : une distance estimée, au dixième de kilomètre. */
export const formatKm = (m: number) => `${decimalMark((Math.round(m / 100) / 10).toFixed(1))} km`;
