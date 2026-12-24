import { formatPace, speedFromPace } from './pace';

/**
 * Zones d'allure, rapportées à la vitesse au seuil comme les zones de puissance le sont à la FTP. On compare des
 * vitesses, pas des allures : l'allure est l'inverse de la vitesse, et 90 % de l'allure ne veut pas dire 90 % de l'effort.
 */
export type PaceZone = 'z1' | 'z2' | 'z3' | 'z4' | 'z5' | 'z6';

export interface PaceZoneInfo {
  id: PaceZone;
  name: string;
  /** Borne basse, en fraction de la vitesse au seuil. */
  from: number;
}

export const PACE_ZONES: PaceZoneInfo[] = [
  { id: 'z1', name: 'Récupération', from: 0 },
  { id: 'z2', name: 'Endurance', from: 0.78 },
  { id: 'z3', name: 'Tempo', from: 0.88 },
  { id: 'z4', name: 'Seuil', from: 0.95 },
  { id: 'z5', name: 'VO2max', from: 1.02 },
  { id: 'z6', name: 'Vitesse', from: 1.1 },
];

/** Zone d'une vitesse (m/s) pour une allure au seuil donnée (s/km). */
export function paceZoneOf(speedMs: number, thresholdPaceSPerKm: number): PaceZone {
  const ratio = speedMs / speedFromPace(thresholdPaceSPerKm);
  let zone: PaceZone = 'z1';
  for (const z of PACE_ZONES) if (ratio >= z.from) zone = z.id;
  return zone;
}

export interface PaceZoneRange {
  id: PaceZone;
  name: string;
  /** Allure la plus lente de la zone, en s/km, comprise ; absente pour la première. */
  slowestSPerKm?: number;
  /** Allure la plus rapide, en s/km, exclue (c'est la plus lente de la zone suivante) ; absente pour la dernière. */
  fastestSPerKm?: number;
}

/** Les zones en allures, à la seconde, pour une allure au seuil donnée : de la plus lente à la plus rapide. */
export function paceZoneRanges(thresholdPaceSPerKm: number): PaceZoneRange[] {
  return PACE_ZONES.map((z, i) => {
    const next = PACE_ZONES[i + 1];
    return {
      id: z.id,
      name: z.name,
      ...(i > 0 ? { slowestSPerKm: Math.floor(thresholdPaceSPerKm / z.from) } : {}),
      ...(next ? { fastestSPerKm: Math.floor(thresholdPaceSPerKm / next.from) } : {}),
    };
  });
}

/** Une zone d'allure écrite : « plus lent que 6:24 », « 6:24 – 5:40 », « 4:32 et plus vite ». */
export function paceRangeText(z: PaceZoneRange): string {
  if (z.slowestSPerKm === undefined) return `plus lent que ${formatPace(z.fastestSPerKm!)}`;
  if (z.fastestSPerKm === undefined) return `${formatPace(z.slowestSPerKm)} et plus vite`;
  return `${formatPace(z.slowestSPerKm)} – ${formatPace(z.fastestSPerKm)}`;
}
