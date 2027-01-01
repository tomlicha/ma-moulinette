import { tr } from '../../shared/i18n/tr';
import { targetWatts, type Workout } from './model';
import { zoneOf, type Zone } from './profile';

export interface ZoneInfo {
  id: Exclude<Zone, 'free'>;
  name: string;
  /** Borne basse, en fraction de FTP. */
  from: number;
}

/** Zones de puissance usuelles, du plus facile au plus dur ; les bornes suivent `zoneOf`. */
export const ZONES: ZoneInfo[] = [
  { id: 'z1', name: tr('Récupération'), from: 0 },
  { id: 'z2', name: 'Endurance', from: 0.56 },
  { id: 'z3', name: tr('Tempo'), from: 0.76 },
  { id: 'z4', name: tr('Seuil'), from: 0.91 },
  { id: 'z5', name: 'VO2max', from: 1.06 },
  { id: 'z6', name: tr('Anaérobie'), from: 1.21 },
];

export interface ZoneRange {
  id: ZoneInfo['id'];
  name: string;
  /** Borne basse en watts ; absente pour la première zone. */
  fromW?: number;
  /** Borne haute en watts, comprise ; absente pour la dernière zone. */
  toW?: number;
}

/** Les zones de puissance en watts pour une FTP donnée, avec les mêmes bornes que `zoneOf` (la borne haute est la basse suivante moins 1 W). */
export function zoneRangesW(ftpW: number): ZoneRange[] {
  return ZONES.map((z, i) => {
    const next = ZONES[i + 1];
    return {
      id: z.id,
      name: z.name,
      ...(i > 0 ? { fromW: Math.round(z.from * ftpW) } : {}),
      ...(next ? { toW: Math.round(next.from * ftpW) - 1 } : {}),
    };
  });
}

export type ZoneTimes = Record<Zone, number>;

/** Secondes passées dans chaque zone d'après la consigne, échantillonnée à la seconde ; un palier libre compte à part. */
export function timeInZones(w: Workout, ftpW: number, zoneFn: (fraction: number) => Exclude<Zone, 'free'> = zoneOf): ZoneTimes {
  const out: ZoneTimes = { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0, z6: 0, free: 0 };
  for (const s of w.steps) {
    for (let t = 0; t < s.durationS; t++) {
      const p = targetWatts(s, t + 0.5, ftpW);
      out[p === undefined ? 'free' : zoneFn(p / ftpW)]++;
    }
  }
  return out;
}

/** Temps d'effort : tempo et au-dessus. */
export const effortSeconds = (z: ZoneTimes) => z.z3 + z.z4 + z.z5 + z.z6;

export function intensityWord(intensity: number): string {
  if (intensity < 0.6) return tr('facile');
  if (intensity < 0.8) return tr('modérée');
  if (intensity < 0.9) return tr('soutenue');
  if (intensity < 1) return tr('difficile');
  return tr('très difficile');
}

/** Une phrase de lecture du temps par zone, sans conseil médical. */
export function zoneReading(z: ZoneTimes, fmt: (s: number) => string): string {
  const above = z.z5 + z.z6;
  if (above > 0) return tr('{above} au-dessus du seuil : séance intense.', { above: fmt(above) });
  if (z.z4 > 0) return tr('{z4} au seuil : séance soutenue.', { z4: fmt(z.z4) });
  if (z.z3 > 0) return tr('Pas de temps au seuil ni au-dessus : séance d’endurance active.');
  return tr('Uniquement de l’endurance et de la récupération : séance facile.');
}

/** Une zone de puissance écrite : « ≤ 111 W », « 112–151 W », « ≥ 242 W ». */
export const powerRangeText = (z: ZoneRange): string =>
  z.fromW === undefined ? `≤ ${z.toW} W` : z.toW === undefined ? `≥ ${z.fromW} W` : `${z.fromW}–${z.toW} W`;
