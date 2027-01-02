import { tr } from '../../shared/i18n/tr';
/**
 * Zones de fréquence cardiaque du sportif, telles que sa plateforme les donne. Elles diffèrent d'un sport à l'autre :
 * à effort égal, le cœur bat plus vite en courant qu'à vélo. Une échelle est la liste croissante des **plafonds** de
 * ses zones, la dernière, sans plafond, mise à part : `[135, 150, 165, 178]` fait cinq zones, Z1 jusqu'à 135 bpm.
 */

export type HrSport = 'bike' | 'run';
export type HrScale = number[];
export type HrZonesBySport = Partial<Record<HrSport, HrScale>>;

export type HrSource = 'intervals' | 'strava';
export const HR_SOURCE_NAME: Record<HrSource, string> = { intervals: 'intervals.icu', strava: 'Strava' };
/** D'où viennent les zones gardées : une plateforme, ou la main du coureur. */
export type HrOrigin = HrSource | 'manual';
export const isHrOrigin = (v: unknown): v is HrOrigin => v === 'manual' || v === 'intervals' || v === 'strava';

export interface HrZones extends HrZonesBySport {
  source: HrOrigin;
}

/** L'échelle si elle est plausible : de 1 à 9 plafonds entiers, croissants, entre 30 et 250 bpm. */
export function hrScale(raw: unknown): HrScale | undefined {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 9) return undefined;
  const ok = raw.every((v, i) => Number.isInteger(v) && v >= 30 && v <= 250 && (i === 0 || v > raw[i - 1]));
  return ok ? (raw as number[]).slice() : undefined;
}

/** Les échelles lisibles de `raw`, sport par sport ; `undefined` s'il n'y en a aucune. */
export function hrZonesBySport(raw: unknown): HrZonesBySport | undefined {
  const r = (raw ?? {}) as Record<string, unknown>;
  const bike = hrScale(r.bike);
  const run = hrScale(r.run);
  return bike || run ? { ...(bike ? { bike } : {}), ...(run ? { run } : {}) } : undefined;
}

/** La zone de `bpm`, à partir de 1. */
export const hrZoneOf = (bpm: number, scale: HrScale): number => 1 + scale.filter((ceiling) => bpm > ceiling).length;

/** Les zones écrites : « ≤ 135 », « 136–150 », « > 178 ». */
export function hrZoneRanges(scale: HrScale): string[] {
  return [`≤ ${scale[0]}`, ...scale.slice(1).map((c, i) => `${scale[i]! + 1}–${c}`), `> ${scale.at(-1)}`];
}

/** Cinq zones quand le coureur n'en a pas encore : quatre plafonds à saisir. */
export const DEFAULT_HR_CEILINGS = 4;

/** Les plafonds saisis : `undefined` si tout est vide, `null` si la saisie ne fait pas une échelle. */
export function typedHrScale(raw: readonly string[]): HrScale | undefined | null {
  const values = raw.map((v) => v.trim());
  if (values.every((v) => !v)) return undefined;
  return hrScale(values.map(Number)) ?? null;
}

/** Ce qu'on dit d'une saisie refusée. */
export const HR_SCALE_ERROR = tr('Zones cardiaques : remplis chaque plafond, de plus en plus haut (30 à 250 bpm).');
