import type { WorldLayout } from './world-layout';

/** Les tronçons de ville des routes d'une ville (`RealRegion.city`) : là où la rue a sa coupe et son mobilier. */

/** Rien à moins de cette distance du bout d'une route (les carrefours du réseau), en m. */
export const JUNCTION_CLEAR_M = 22;

/** Un tronçon de rue : la route `edge` de `from` à `to`. */
export interface StreetStretch {
  edge: string;
  from: number;
  to: number;
}

/** Les tronçons de ville des routes d'une ville, sans les abords des carrefours. */
export function cityStreetStretches(layout: WorldLayout): StreetStretch[] {
  const city = new Set(layout.regions.flatMap((r) => r.def.city?.edges ?? []));
  return layout.network.landmarks.flatMap((l) => {
    if (l.kind !== 'stretch' || l.character !== 'town' || !city.has(l.edge)) return [];
    const length = layout.network.edges.get(l.edge)!.lengthM;
    const from = Math.max(l.from, JUNCTION_CLEAR_M);
    const to = Math.min(l.to, length - JUNCTION_CLEAR_M);
    return to > from ? [{ edge: l.edge, from, to }] : [];
  });
}

/** La route `edge`, de `s0` à `s1`, est-elle tout entière dans une de ces rues ? */
export function inStreet(stretches: readonly StreetStretch[], edge: string, s0: number, s1 = s0): boolean {
  return stretches.some((t) => t.edge === edge && s0 >= t.from && s1 <= t.to);
}
