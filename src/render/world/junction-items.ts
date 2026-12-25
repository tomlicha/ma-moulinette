import { surfaceY } from './cross-ground';
import { ALLEY_HALF_M, ALLEY_REACH_M, armPoints, inCrossStreet, type Alley, type Mouth } from './cross-streets';
import { hash } from './building-parts';
import { SIDEWALK_LIFT_M, type StreetPart, type StreetPlacement } from './street-layout';
import { sideOf, type WorldLayout } from './world-layout';

/**
 * Les objets des carrefours (feu, ARRÊT, barrière de course, voiture qui attend) et des ruelles (clôtures, hangars,
 * bacs fleuris) : leurs places seules. `city-streets.ts` les pose avec le reste de la rue.
 */

/** La barrière, à cette distance de l'axe du circuit, au-delà du trottoir et du passage piéton, en m. */
const BARRIER_LAT_M = 8.2;
/** La voiture qui attend : son milieu, derrière la barrière, en m le long de la rue. */
const WAIT_M = 5.5;
/** La ligne d'arrêt, à cette distance de la barrière, avant le nez de la voiture qui attend, en m. */
const STOP_LINE_PAST_M = 1.2;
const BARRIER_M = 2.3;
const FENCE_M = 2.4;
const PLAIN = 0xffffff;
const CAR_COLORS = [0xd9433b, 0x2f6fd0, 0xf2f2ee, 0x3c424c, 0xb9c0c8, 0x2f9a78];

/** Le `+x` de l'objet tourné vers la direction (`x`, `z`). */
const facing = (x: number, z: number) => Math.atan2(-z, x);

export function junctionItems(layout: WorldLayout, mouths: readonly Mouth[]): StreetPlacement[] {
  const out: StreetPlacement[] = [];
  const put = (part: StreetPart, x: number, z: number, yaw: number, lift = 0.07, color = PLAIN) => out.push({ part, x, y: surfaceY(layout, x, z) + lift, z, yaw, pitch: 0, color });
  const lit: Mouth[] = [];
  for (const m of mouths) {
    const e = layout.network.edges.get(m.edge)!;
    const half = m.arm.width / 2;
    const line = armPoints(m.arm, 0.5);
    const at = line.find((p) => layout.nearestRoad(p.x, p.z).dist >= BARRIER_LAT_M);
    if (at) {
      // La direction de la rue, en s'éloignant du circuit.
      const dx = Math.cos(at.heading);
      const dz = Math.sin(at.heading);
      const n = Math.max(2, Math.round(m.arm.width / BARRIER_M));
      for (let k = 0; k < n; k++) {
        const off = (k - (n - 1) / 2) * BARRIER_M;
        const x = at.x - dz * off;
        const z = at.z + dx * off;
        // En biais, un bout de la barrière approcherait trop du trottoir : il recule le long de la rue.
        const back = Math.max(0, BARRIER_LAT_M - 0.6 - layout.nearestRoad(x, z).dist);
        put('barrier', x + dx * back, z + dz * back, facing(-dx, -dz));
      }
      // La voiture attend sur la voie de droite de qui arrive vers le circuit.
      const wait = line.find((p) => p.d >= at.d + WAIT_M);
      if (wait && layout.nearestRoad(wait.x, wait.z).dist > 11) {
        const x = wait.x + Math.sin(wait.heading) * half * 0.45;
        const z = wait.z - Math.cos(wait.heading) * half * 0.45;
        if (layout.nearestRoad(x, z).dist > 11) {
          const kind = hash(m.s * 0.73, m.side * 5.9);
          // Le nez (+z de la voiture) vers le circuit.
          put(kind < 0.4 ? 'sedan' : kind < 0.75 ? 'hatch' : 'suv', x, z, Math.atan2(-Math.cos(wait.heading), -Math.sin(wait.heading)), 0.07, CAR_COLORS[Math.floor(hash(m.s, m.side * 2.7) * CAR_COLORS.length)]!);
        }
      }
      if (m.arm.stop && !m.arm.signals) {
        // À droite de qui arrive vers le circuit, la face tournée vers lui ; la ligne barre sa voie, derrière la barrière.
        const x = at.x + dz * (half + 0.7);
        const z = at.z - dx * (half + 0.7);
        if (layout.nearestRoad(x, z).dist > 6.5 && !inCrossStreet(mouths, x, z, 0)) {
          put('stop', x, z, facing(dx, dz), SIDEWALK_LIFT_M);
          put('stopline', at.x + dx * STOP_LINE_PAST_M + dz * half * 0.5, at.z + dz * STOP_LINE_PAST_M - dx * half * 0.5, facing(dx, dz), 0.09);
        }
      }
    }
    // Un feu par carrefour et par côté, sur le trottoir du circuit, juste avant la rue.
    if (!m.arm.signals || lit.some((o) => o.edge === m.edge && o.side === m.side && Math.abs(o.s - m.s) < 25)) continue;
    const s = m.from - 0.9;
    const p = e.pointAt(s);
    const across = sideOf(e.headingAt(s));
    const x = p.x + across.x * m.side * 6.2;
    const z = p.z + across.z * m.side * 6.2;
    if (inCrossStreet(mouths, x, z, -0.2) || layout.nearestRoad(x, z).dist < 5.8) continue;
    lit.push(m);
    out.push({ part: 'light', x, y: layout.y(e.altitudeAt(s), p.x, p.z) + SIDEWALK_LIFT_M, z, yaw: facing(-across.x * m.side, -across.z * m.side), pitch: 0, color: PLAIN });
  }
  return out;
}

/** `free(x, z, r)` : la place est-elle hors des immeubles ? */
export function alleyItems(layout: WorldLayout, alleys: readonly Alley[], free: (x: number, z: number, r: number) => boolean): StreetPlacement[] {
  const out: StreetPlacement[] = [];
  for (const a of alleys) {
    const e = layout.network.edges.get(a.edge)!;
    const p = e.pointAt(a.s);
    const across = sideOf(e.headingAt(a.s));
    const dx = across.x * a.side;
    const dz = across.z * a.side;
    /** Au point `lat` de la ruelle, à `off` de son milieu (`way` : de quel côté), tourné vers la voie. */
    const put = (part: StreetPart, lat: number, way: number, off: number, r: number) => {
      const x = p.x + dx * lat - dz * way * off;
      const z = p.z + dz * lat + dx * way * off;
      if (!free(x, z, r) || layout.nearestRoad(x, z).dist <= 8) return;
      out.push({ part, x, y: surfaceY(layout, x, z) + 0.03, z, yaw: facing(dz * way, -dx * way), pitch: 0, color: PLAIN });
    };
    const shedWay = hash(a.s, a.side) < 0.5 ? 1 : -1;
    const shedAt = 17 + Math.floor(4 * hash(a.s * 0.7, a.side * 3));
    for (let lat = 9.5; lat <= ALLEY_REACH_M - 1; lat += FENCE_M) {
      for (const way of [1, -1]) {
        if (way === shedWay && Math.abs(lat - shedAt) < 2.6) continue; // le hangar tient lieu de clôture
        put('woodfence', lat, way, ALLEY_HALF_M + 0.1, 0.15);
      }
    }
    put('shed', shedAt, shedWay, ALLEY_HALF_M + 1.2, 1.1);
    for (const [k, lat] of [10.5, 14.5, 20.5].entries()) put('bush', lat, k % 2 ? shedWay : -shedWay, ALLEY_HALF_M - 0.3, 0.3);
  }
  return out;
}
