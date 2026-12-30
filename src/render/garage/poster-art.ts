/**
 * Ce qui distingue l'affiche d'un parcours (docs/design/accueil-garage.md) : ses teintes, et le relief que suit sa crête
 * la plus proche. Des données seulement : le dessin est dans `garage-textures.ts`.
 */

import type { CourseDef, RoadNetwork } from '../../domain/course/network';

export type PosterTheme = 'day' | 'night' | 'indoor';

export interface PosterPalette {
  theme: PosterTheme;
  /** Le ciel (ou la salle), du haut vers le bas. */
  sky: readonly [string, string, string];
  /** Les crêtes (ou les anneaux de la piste), de la plus lointaine à la plus proche. */
  ridges: readonly [string, string, string];
}

const PALETTES: Record<string, PosterPalette> = {
  col: { theme: 'day', sky: ['#e8641c', '#ffc21a', '#ffe7a6'], ridges: ['#9a3b2f', '#1f6f68', '#14463f'] },
  rive: { theme: 'day', sky: ['#2f8fd6', '#8fd0ee', '#e8f6e0'], ridges: ['#4a7fa8', '#3f9a6a', '#1f6b52'] },
  'alpe-dhuez': { theme: 'day', sky: ['#6a3fa0', '#f2776b', '#ffd9a0'], ridges: ['#5b4b8a', '#8a3f5f', '#3d2b4f'] },
  tremblant: { theme: 'day', sky: ['#c2410c', '#f59e0b', '#fde7b0'], ridges: ['#8a4a22', '#b45309', '#5c2d0e'] },
  montreal: { theme: 'day', sky: ['#1d4ed8', '#38bdf8', '#fef3c7'], ridges: ['#64748b', '#be123c', '#1e293b'] },
  'arc-en-ciel': { theme: 'night', sky: ['#0b1030', '#2a1f66', '#7a3fa8'], ridges: ['#ff5d8f', '#2ec4b6', '#1b1b4a'] },
  stade: { theme: 'indoor', sky: ['#1f4e8c', '#3f7fc0', '#b9dcf2'], ridges: ['#c4553f', '#d9745c', '#4f8f3e'] },
  velodrome: { theme: 'indoor', sky: ['#222a3a', '#3a465c', '#6b7a94'], ridges: ['#c08a52', '#2f6fb0', '#14263d'] },
};
const UNKNOWN: PosterPalette = { theme: 'day', sky: ['#2563a8', '#7cc0e8', '#fbe9c0'], ridges: ['#7c8a5a', '#4f7a3a', '#2f4f2a'] };

export const posterPalette = (courseId: string): PosterPalette => PALETTES[courseId] ?? UNKNOWN;

/** Dénivelé à partir duquel la crête occupe toute sa hauteur, en m : en deçà, un parcours plat reste plat. */
const FULL_RELIEF_M = 120;

/** Les altitudes le long du parcours, à pas régulier, de 0 (le point le plus bas) à 1 au plus. */
export function posterProfile(network: RoadNetwork, course: CourseDef, points = 48): number[] {
  const along: { d: number; alt: number }[] = [];
  let start = 0;
  for (const { edge, forward } of network.courseLegs(course)) {
    const samples = edge.sample(20, true);
    if (!forward) samples.reverse();
    for (const p of samples) along.push({ d: start + (forward ? p.s : edge.lengthM - p.s), alt: p.altitude });
    start += edge.lengthM;
  }
  let k = 0;
  const alts = Array.from({ length: points }, (_, i) => {
    const d = (start * i) / (points - 1);
    while (k < along.length - 2 && along[k + 1]!.d < d) k++;
    const a = along[k]!;
    const b = along[k + 1] ?? a;
    const t = b.d > a.d ? Math.min(1, Math.max(0, (d - a.d) / (b.d - a.d))) : 0;
    return a.alt + (b.alt - a.alt) * t;
  });
  const low = Math.min(...alts);
  const range = Math.max(FULL_RELIEF_M, Math.max(...alts) - low);
  return alts.map((v) => (v - low) / range);
}
