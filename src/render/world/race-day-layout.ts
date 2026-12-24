import { drain, type Steps } from '../../shared/util/background';
import { hash } from './building-parts';
import { SHIRTS, type Person } from './crowd';
import { junctionArms, junctionOutline, type Pt } from './junction-shape';
import { PARKING_LIFT_M, placeOnStreet, SIDEWALK_LIFT_M, type Street } from './street-layout';
import { ROAD_HALF, type WorldLayout } from './world-layout';

/**
 * Le jour de course à l'arrivée du circuit de Montréal, avenue du Parc : des places seules. La ligne est sous l'arche
 * d'arrivée du parcours, un peu après le coude que fait la route au nœud (`montreal-arrivee`).
 */

export const FINISH_LINE = { edge: 'montreal-parc', s: 22 } as const;
/** La zone de la fête : les 200 m de la dernière ligne droite, le coude, la ligne et le début de la montée. */
export const RACE_ZONES = [
  { edge: 'montreal-parc-bas', from: 0, to: 220 },
  { edge: 'montreal-parc', from: 0, to: 90 },
] as const;

/** Distances à l'axe, en m : barrières au bord de la chaussée, deux rangs de public, les oriflammes entre eux, les tentes au fond. */
const BARRIER_LAT_M = 4.2;
const FLAG_LAT_M = 4.55;
const RANK_LATS_M = [4.95, 5.95];
const TENT_LAT_M = 9.6;
const BARRIER_M = 2.3;
const PERSON_M = 0.8;
const FLAG_M = 10;
const TENT_M = 9;
/** Banderoles, oriflammes et tentes à moins de cette distance de la ligne, en m. */
const DRESSED_M = 100;
const TENTS_M = 70;
/** Places cherchées entre deux pauses : chacune cherche la route la plus proche. */
const PER_SLICE = 60;
/** Les couleurs des banderoles et des tentes. */
const BANNERS = [0x1f3a8a, 0xd8262f, 0xf5f5f5, 0xf6d32a];
const CANOPIES = [0xf5f5f5, 0x24419a, 0xd8262f];

export interface Spot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}
export type Tinted = Spot & { color: number };

export interface RaceDayPlan {
  barriers: Spot[];
  banners: Tinted[];
  people: Person[];
  flags: Tinted[];
  tents: Tinted[];
}

type Zone = (typeof RACE_ZONES)[number];

/** La route d'une zone, comme un tronçon de rue (`placeOnStreet`). */
function streetOf(layout: WorldLayout, zone: Zone): Street {
  const e = layout.network.edges.get(zone.edge)!;
  return {
    from: zone.from,
    to: zone.to,
    pointAt: (s) => e.pointAt(s),
    headingAt: (s) => e.headingAt(s),
    heightAt: (s) => {
      const p = e.pointAt(s);
      return layout.y(e.altitudeAt(s), p.x, p.z);
    },
  };
}

/** Les zones dont la route existe dans ce monde. */
const zonesOf = (layout: WorldLayout) => RACE_ZONES.filter((z) => layout.network.edges.has(z.edge));

/** Le revêtement du carrefour du nœud déborde les deux chaussées au coude : rien ne s'y pose. */
function pavedAtNode(layout: WorldLayout): (p: Pt) => boolean {
  const node = layout.network.nodes.get('montreal-arrivee');
  if (!node) return () => false;
  const outline = junctionOutline(junctionArms(layout.network, node), () => ROAD_HALF + 0.3);
  return (p) =>
    outline.reduce((inside, a, i) => {
      const b = outline[(i + 1) % outline.length]!;
      return a.z > p.z !== b.z > p.z && p.x < a.x + ((p.z - a.z) / (b.z - a.z)) * (b.x - a.x) ? !inside : inside;
    }, false);
}

/** Distance à la ligne le long du parcours, en m. */
const fromLine = (zone: Zone, s: number) => (zone.edge === FINISH_LINE.edge ? Math.abs(s - FINISH_LINE.s) : FINISH_LINE.s + s);
/** Rien que des barrières et du public à cette distance de la ligne : les poteaux de l'arche sont là, en m. */
const POSTS_M = 5;

/** La part des places du public occupées : serrée à la ligne, clairsemée au loin. */
const density = (d: number) => (d < 60 ? 0.9 : d < 100 ? 0.7 : 0.45 - (Math.min(d, 200) - 100) * 0.002);

export const raceDayPlan = (layout: WorldLayout): RaceDayPlan => drain(raceDaySteps(layout));

/** `raceDayPlan` par étapes : des centaines de places à essayer. */
export function* raceDaySteps(layout: WorldLayout): Steps<RaceDayPlan> {
  const plan: RaceDayPlan = { barriers: [], banners: [], people: [], flags: [], tents: [] };
  const paved = pavedAtNode(layout);
  /** La place à `lat` de l'axe ; rien sur le carrefour, ni si une autre chaussée passe plus près. */
  const at = (street: Street, s: number, side: number, lat: number, lift: number): Spot | undefined => {
    const p = placeOnStreet(street, 'barrier', s, side, lat, lift, 0);
    if (paved(p) || layout.nearestRoad(p.x, p.z).dist < lat - 0.15) return undefined;
    return { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch };
  };
  /** Au nœud, les deux routes se rejoignent : on ne pose pas deux objets l'un dans l'autre. */
  const apart = (list: readonly { x: number; z: number }[], p: Spot, m: number) => !list.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < m);
  for (const zone of zonesOf(layout)) {
    const street = streetOf(layout, zone);
    for (const side of [1, -1]) {
      for (let s = zone.from + BARRIER_M / 2, k = 0; s < zone.to; s += BARRIER_M, k++) {
        if (k % PER_SLICE === 0) yield;
        const b = at(street, s, side, BARRIER_LAT_M, PARKING_LIFT_M);
        if (!b || !apart(plan.barriers, b, 1.7)) continue;
        plan.barriers.push(b);
        if (fromLine(zone, s) < DRESSED_M) plan.banners.push({ ...b, color: BANNERS[Math.floor(k / 3) % BANNERS.length]! });
      }
      for (const [rank, lat] of RANK_LATS_M.entries()) {
        const lift = lat > 5.6 ? SIDEWALK_LIFT_M : PARKING_LIFT_M;
        for (let s = zone.from + PERSON_M / 2, k = 0; s < zone.to; s += PERSON_M, k++) {
          if (k % PER_SLICE === 0) yield;
          const r = (salt: number) => hash(k * 1.37 + salt, side * 3.1 + rank * 11.3 + zone.to);
          // Le second rang, plus clairsemé.
          if (r(0) > density(fromLine(zone, s)) * (rank ? 0.6 : 1)) continue;
          const p = at(street, s + (r(1) - 0.5) * 0.3, side, lat + (r(2) - 0.5) * 0.2, lift);
          if (!p || !apart(plan.people, p, 0.45)) continue;
          plan.people.push({
            x: p.x,
            y: p.y,
            z: p.z,
            // Les épaules le long de la route : face à la course (`+z`), chacun un peu de travers.
            yaw: p.yaw + Math.PI / 2 + (r(3) - 0.5) * 0.6,
            cheer: r(4) < 0.45,
            shirt: SHIRTS[Math.floor(r(5) * SHIRTS.length)]!,
            scale: 0.92 + r(6) * 0.16,
            phase: r(7),
          });
        }
      }
      for (let s = zone.from + FLAG_M / 2, k = 0; s < zone.to; s += FLAG_M, k++) {
        const f = fromLine(zone, s) < DRESSED_M && fromLine(zone, s) > POSTS_M ? at(street, s, side, FLAG_LAT_M, PARKING_LIFT_M) : undefined;
        if (f && apart(plan.flags, f, 4)) plan.flags.push({ ...f, color: BANNERS[(k + (side > 0 ? 0 : 1)) % BANNERS.length]! });
      }
      for (let s = zone.from + TENT_M / 2, k = 0; s < zone.to; s += TENT_M, k++) {
        const t = fromLine(zone, s) < TENTS_M ? at(street, s, side, TENT_LAT_M, 0) : undefined;
        if (t && apart(plan.tents, t, 4)) plan.tents.push({ ...t, y: layout.groundY(t.x, t.z), pitch: 0, color: CANOPIES[(k + (side > 0 ? 0 : 1)) % CANOPIES.length]! });
      }
    }
  }
  return plan;
}

/** La place que prend la fête : des cercles de rayon `r` le long de la zone, où rien d'autre ne se pose. */
export function raceClearings(layout: WorldLayout, r: number): { x: number; z: number; r: number }[] {
  return zonesOf(layout).flatMap((zone) => {
    const e = layout.network.edges.get(zone.edge)!;
    const steps = Math.ceil((zone.to - zone.from) / 6);
    return Array.from({ length: steps + 1 }, (_, k) => {
      const p = e.pointAt(zone.from + ((zone.to - zone.from) * k) / steps);
      return { x: p.x, z: p.z, r };
    });
  });
}
