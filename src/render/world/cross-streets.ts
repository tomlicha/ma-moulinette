import { crossStreets, type CityBuilding, type CrossStreet } from '../../domain/course/courses/montreal-city';
import { drain, type Steps } from '../../shared/util/background';
import { SIDEWALK_OUT_M } from './street-layout';
import { inStreet, type StreetStretch } from './street-stretches';
import { forwardOf, ROAD_HALF, sideOf, type WorldLayout } from './world-layout';

/**
 * Les rues transversales et les ruelles de Montréal : où elles coupent les bords du circuit, ce qu'elles occupent. Sans
 * dessin : le sol est dans `world.ts`, les objets dans `city-streets.ts`.
 */

/** Un débouché : la rue `arm` part de la route `edge` en `s`, du côté `side` (1 : celui de `sideOf`), et ouvre ses bords de `from` à `to`. */
export interface Mouth {
  edge: string;
  side: 1 | -1;
  s: number;
  from: number;
  to: number;
  arm: CrossStreet;
}

/** Une ruelle : elle s'ouvre sur la route `edge` en `s`, du côté `side`. */
export interface Alley {
  edge: string;
  side: 1 | -1;
  s: number;
}

/** Demi-largeur d'une ruelle et sa profondeur depuis l'axe de la route, en m. */
export const ALLEY_HALF_M = 1.75;
export const ALLEY_REACH_M = 25;
/** Deux ruelles d'un même côté au moins à cette distance, en m. */
const ALLEY_EVERY_M = 150;
/** Essais de ruelle entre deux `yield` : de quoi tenir sous la milliseconde sur un téléphone lent. */
const ALLEY_TRIES_PER_STEP = 16;
/** Maille de la grille des immeubles, en m. */
const CELL_M = 64;

/** Les débouchés des rues transversales sur les tronçons de ville. */
export function cityMouths(layout: WorldLayout, stretches: readonly StreetStretch[], streets: readonly CrossStreet[] = crossStreets()): Mouth[] {
  return streets.flatMap((arm) => {
    const start = arm.pts[0]!;
    const hit = layout.nearestRoad(start.x, start.z);
    if (hit.dist > 3) return [];
    const e = layout.edges[hit.edge]!;
    const p = e.pointAt(hit.s);
    const h = e.headingAt(hit.s);
    const f = forwardOf(h);
    const across = sideOf(h);
    // La direction de la rue, sur ses dix premiers mètres.
    const to = arm.pts.find((q) => Math.hypot(q.x - start.x, q.z - start.z) >= 10) ?? arm.pts[arm.pts.length - 1]!;
    const len = Math.hypot(to.x - start.x, to.z - start.z) || 1;
    const along = ((to.x - start.x) * f.x + (to.z - start.z) * f.z) / len;
    const out = ((to.x - start.x) * across.x + (to.z - start.z) * across.z) / len;
    if (Math.abs(out) < 0.5) return [];
    const end = arm.pts[arm.pts.length - 1]!;
    const side = ((end.x - p.x) * across.x + (end.z - p.z) * across.z > 0 ? 1 : -1) as 1 | -1;
    // Une rue en biais traverse les bandes du bord en glissant le long de la route.
    const centre = (lat: number) => hit.s + (lat * along) / Math.abs(out);
    const half = arm.width / 2 / Math.abs(out);
    const from = Math.min(centre(ROAD_HALF), centre(SIDEWALK_OUT_M)) - half;
    const until = Math.max(centre(ROAD_HALF), centre(SIDEWALK_OUT_M)) + half;
    return inStreet(stretches, e.id, from, until) ? [{ edge: e.id, side, s: hit.s, from, to: until, arm }] : [];
  });
}

/** Le bord `side` de la route `edge` en `s` est-il ouvert par une rue, à `margin` près ? */
export function inMouth(mouths: readonly Mouth[], edge: string, side: 1 | -1, s: number, margin = 0): boolean {
  return mouths.some((m) => m.edge === edge && m.side === side && s >= m.from - margin && s <= m.to + margin);
}

/** La boîte qui contient une rue transversale : un point plus loin que sa demi-largeur de cette boîte n'est pas dessus. */
const armBoxes = new WeakMap<CrossStreet, { x0: number; x1: number; z0: number; z1: number }>();
function boxOf(arm: CrossStreet) {
  let box = armBoxes.get(arm);
  if (!box) {
    box = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
    for (const p of arm.pts) {
      box.x0 = Math.min(box.x0, p.x);
      box.x1 = Math.max(box.x1, p.x);
      box.z0 = Math.min(box.z0, p.z);
      box.z1 = Math.max(box.z1, p.z);
    }
    armBoxes.set(arm, box);
  }
  return box;
}

/** (x, z) est-il sur la chaussée d'une rue transversale, élargie de `margin` ? */
export function inCrossStreet(mouths: readonly Mouth[], x: number, z: number, margin: number): boolean {
  return mouths.some(({ arm }) => {
    const reach = arm.width / 2 + margin;
    const box = boxOf(arm);
    if (x < box.x0 - reach || x > box.x1 + reach || z < box.z0 - reach || z > box.z1 + reach) return false;
    return arm.pts.some((b, i) => {
      const a = arm.pts[i - 1];
      if (!a) return false;
      const ex = b.x - a.x;
      const ez = b.z - a.z;
      const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)));
      return Math.hypot(x - a.x - ex * t, z - a.z - ez * t) < reach;
    });
  });
}

/** (x, z) est-il dans la voie d'une ruelle, élargie de `margin` ? */
export function inAlley(layout: WorldLayout, alleys: readonly Alley[], x: number, z: number, margin: number): boolean {
  return alleys.some((a) => {
    const e = layout.network.edges.get(a.edge)!;
    const p = e.pointAt(a.s);
    if ((x - p.x) ** 2 + (z - p.z) ** 2 > (ALLEY_REACH_M + 6) ** 2) return false;
    const across = sideOf(e.headingAt(a.s));
    const out = (x - p.x) * across.x * a.side + (z - p.z) * across.z * a.side;
    const off = Math.abs((x - p.x) * across.z - (z - p.z) * across.x);
    return out > 0 && out < ALLEY_REACH_M + margin && off < ALLEY_HALF_M + margin;
  });
}

/** Les points d'une rue transversale tous les `step` mètres, depuis le circuit. */
export function armPoints(arm: CrossStreet, step: number): { x: number; z: number; heading: number; d: number }[] {
  const out: { x: number; z: number; heading: number; d: number }[] = [];
  let before = 0;
  for (let i = 1; i < arm.pts.length; i++) {
    const a = arm.pts[i - 1]!;
    const b = arm.pts[i]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const heading = Math.atan2(b.z - a.z, b.x - a.x);
    for (let d = out.length ? out[out.length - 1]!.d + step : 0; d <= before + len; d += step) {
      const t = len ? (d - before) / len : 0;
      out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading, d });
    }
    before += len;
  }
  return out;
}

/** Les emprises des rues et de leurs trottoirs, hors du circuit : ni immeuble, ni arbre, ni décor de Noël dessus. */
export function crossClearings(layout: WorldLayout, mouths: readonly Mouth[]): { x: number; z: number; r: number }[] {
  return mouths.flatMap(({ arm }) => {
    const r = arm.width / 2 + 2;
    return armPoints(arm, 3).filter((p) => layout.nearestRoad(p.x, p.z).dist > r + 0.1).map((p) => ({ x: p.x, z: p.z, r }));
  });
}

/** Les intervalles de [`from`, `to`] qu'aucune coupe ne couvre. */
export function openSpans(from: number, to: number, cuts: readonly { from: number; to: number }[]): [number, number][] {
  const out: [number, number][] = [];
  let at = from;
  for (const c of [...cuts].sort((a, b) => a.from - b.from)) {
    if (c.from > at && at < to) out.push([at, Math.min(c.from, to)]);
    at = Math.max(at, c.to);
  }
  if (at < to) out.push([at, to]);
  return out;
}

/** Un point est-il à plus de `r` de toutes les emprises ? Les immeubles sont rangés par case. */
export function outsideBuildings(buildings: readonly CityBuilding[]): (x: number, z: number, r: number) => boolean {
  const cells = new Map<string, CityBuilding[]>();
  for (const b of buildings) {
    const reach = Math.hypot(b.w, b.d) / 2 + 3;
    for (let i = Math.floor((b.x - reach) / CELL_M); i <= Math.floor((b.x + reach) / CELL_M); i++) {
      for (let j = Math.floor((b.z - reach) / CELL_M); j <= Math.floor((b.z + reach) / CELL_M); j++) {
        const key = `${i},${j}`;
        const list = cells.get(key);
        if (list) list.push(b);
        else cells.set(key, [b]);
      }
    }
  }
  return (x, z, r) =>
    !(cells.get(`${Math.floor(x / CELL_M)},${Math.floor(z / CELL_M)}`) ?? []).some((b) => {
      const dx = x - b.x;
      const dz = z - b.z;
      const c = Math.cos(b.angle);
      const s = Math.sin(b.angle);
      return Math.abs(dx * c + dz * s) < b.w / 2 + r && Math.abs(-dx * s + dz * c) < b.d / 2 + r;
    });
}

/**
 * Les ruelles : là où un passage libre et plat s'enfonce entre deux immeubles, pas trop près d'une rue. Par étapes : on
 * essaie un point tous les 2 m de chaque rue, ce qui, d'un bloc, figeait la page plus d'une seconde au lancement.
 */
export function* alleySpotsSteps(layout: WorldLayout, stretches: readonly StreetStretch[], mouths: readonly Mouth[], buildings: readonly CityBuilding[]): Steps<Alley[]> {
  const clear = outsideBuildings(buildings);
  const out: Alley[] = [];
  const gap = ALLEY_HALF_M + 0.15;
  for (const t of stretches) {
    const e = layout.network.edges.get(t.edge)!;
    for (const side of [1, -1] as const) {
      let tried = 0;
      for (let s = t.from + 6; s <= t.to - 6; s += 2) {
        if (++tried % ALLEY_TRIES_PER_STEP === 0) yield;
        if (out.some((a) => a.edge === t.edge && a.side === side && Math.abs(a.s - s) < ALLEY_EVERY_M)) continue;
        if (inMouth(mouths, t.edge, side, s, 10)) continue;
        const at = (along: number, lat: number) => {
          const p = e.pointAt(s + along);
          const across = sideOf(e.headingAt(s + along));
          return { x: p.x + across.x * side * lat, z: p.z + across.z * side * lat };
        };
        // Le passage doit être libre sur 17 m depuis le trottoir, entre deux immeubles (un mur de part et d'autre). Les
        // contrôles se font du moins cher au plus cher : presque tous les points tombent sur les premiers.
        const origin = e.pointAt(s);
        const across = sideOf(e.headingAt(s));
        const lane: { x: number; z: number }[] = [];
        for (let k = 0; k < 12; k++) {
          const lat = SIDEWALK_OUT_M + 0.4 + k * 1.5;
          lane.push({ x: origin.x + across.x * side * lat, z: origin.z + across.z * side * lat });
        }
        if (!lane.every((p) => clear(p.x, p.z, gap))) continue;
        if (![-6, 6].every((along) => [12, 15, 18, 21].some((lat) => !clear(at(along, lat).x, at(along, lat).z, 0.5)))) continue;
        const road = layout.y(e.altitudeAt(s), origin.x, origin.z);
        if (!lane.every((p) => !inCrossStreet(mouths, p.x, p.z, 2) && Math.abs(layout.groundY(p.x, p.z) - road) < 0.8 && layout.nearestRoad(p.x, p.z).dist >= 7)) continue;
        out.push({ edge: t.edge, side, s });
      }
    }
  }
  return out;
}

/** Les ruelles, d'un bloc (tests, outils) : voir `alleySpotsSteps`. */
export function alleySpots(layout: WorldLayout, stretches: readonly StreetStretch[], mouths: readonly Mouth[], buildings: readonly CityBuilding[]): Alley[] {
  return drain(alleySpotsSteps(layout, stretches, mouths, buildings));
}
