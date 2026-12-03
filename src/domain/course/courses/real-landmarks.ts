import { regionToWorld, type Landmark, type RealRegion } from '../network';
import type { MeasuredLandmarks } from './landmarks-data';

/** Une route mesurée, telle que son fichier de région la pose dans le monde : son tracé en plan et sa longueur. */
export interface PlacedRoad {
  /** Identifiant de la route dans le réseau. */
  edge: string;
  /** Tracé mesuré, déjà tourné et posé dans le monde. */
  plan: readonly (readonly [number, number])[];
  lengthM: number;
  /** Une voie rapide : sa route et ses destinations, dans chaque sens (voir `Landmark` `stretch`). */
  signs?: { ahead: readonly [string, string]; behind: readonly [string, string] };
}

/** Point du tracé à l'abscisse `s`, en suivant la ligne brisée. */
function pointOn(plan: PlacedRoad['plan'], s: number): [number, number] {
  let rest = s;
  for (let i = 1; i < plan.length; i++) {
    const [ax, az] = plan[i - 1]!;
    const [bx, bz] = plan[i]!;
    const len = Math.hypot(bx - ax, bz - az);
    if (rest <= len && len > 0) return [ax + ((bx - ax) * rest) / len, az + ((bz - az) * rest) / len];
    rest -= len;
  }
  const last = plan[plan.length - 1]!;
  return [last[0], last[1]];
}

/**
 * Les repères relevés dans OpenStreetMap (`tools/routes/landmarks.mjs`) d'une région, posés dans le monde : les sites à
 * leur vraie place (tournée comme le tracé), les panneaux d'entrée et les tronçons sur leur route. Les abscisses sont
 * celles du tracé mesuré ; la route du réseau, lissée, a la même longueur au mètre près : on les borne à elle.
 */
export function placeLandmarks(data: MeasuredLandmarks, place: Pick<RealRegion, 'origin' | 'turns'>, roads: Record<string, PlacedRoad>): Landmark[] {
  const road = (id: string) => {
    const r = roads[id];
    if (!r) throw new Error(`repères : route mesurée ${id} inconnue`);
    return r;
  };
  const within = (r: PlacedRoad, s: number) => Math.min(Math.max(s, 0), r.lengthM - 1);
  const out: Landmark[] = [];
  for (const site of data.sites) {
    const r = road(site.road);
    const [x, z] = regionToWorld(place, site.x, site.z);
    out.push({ kind: 'site', edge: r.edge, s: within(r, site.s), x, z, name: site.name, model: site.model });
  }
  for (const e of data.entries) {
    const r = road(e.road);
    const s = within(r, e.s);
    const [x, z] = pointOn(r.plan, s);
    out.push({ kind: 'site', edge: r.edge, s, x, z, name: e.name, back: e.back, model: e.model });
  }
  for (const t of data.stretches) {
    const r = road(t.road);
    const fast = t.character === 'highway' || t.character === 'ramp';
    out.push({ kind: 'stretch', edge: r.edge, from: within(r, t.from), to: within(r, t.to), character: t.character, ...(fast && r.signs ? { road: r.signs } : {}) });
  }
  for (const b of data.bridges) {
    const r = road(b.road);
    out.push({ kind: 'bridge', edge: r.edge, from: within(r, b.from), to: within(r, b.to), ...(b.name ? { name: b.name } : {}) });
  }
  return out;
}
