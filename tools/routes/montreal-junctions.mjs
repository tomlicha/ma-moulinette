// Les rues qui débouchent sur le circuit de Montréal (docs/superpowers/specs/2026-12-24-montreal-carrefours-design.md),
// relevées dans OpenStreetMap : chaque bras part de l'axe du circuit et s'éloigne de `REACH_M`, avec sa largeur (selon sa
// catégorie), et s'il a un feu ou un panneau d'arrêt à son débouché.
//
//   node tools/routes/montreal-junctions.mjs
//
// Écrit src/domain/course/courses/montreal-junctions-data.ts (chargé avec la vue 3D seulement). © les contributeurs
// d'OpenStreetMap (ODbL). La côte Camillien-Houde, dans le parc, n'est pas balayée.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { REGIONS, frameOf, overpass, project } from './landmarks-lib.mjs';
import { resample, wait } from './measured-roads.mjs';

const OUT = fileURLToPath(new URL('../../src/domain/course/courses/montreal-junctions-data.ts', import.meta.url));
/** Longueur d'un bras, depuis l'axe du circuit, en m. */
const REACH_M = 45;
/** Une rue qui s'arrête à moins de cela de l'axe y débouche (l'autre chaussée d'une avenue), en m. */
const TOUCH_M = 12;
/** Une rue plus parallèle au circuit que cela n'est pas un débouché (sinus de l'angle). */
const MIN_SIN = 0.5;
/** Deux débouchés du même côté plus proches que cela n'en font qu'un (terre-plein), en m. */
const MERGE_M = 18;
/** Largeur de la chaussée selon la catégorie, en m. */
const WIDTH_M = { primary: 10, secondary: 10, tertiary: 8, unclassified: 7, residential: 7, living_street: 6 };

const region = REGIONS.montreal;
const { toLatLon, toLocal } = frameOf(region);

const lines = Object.entries(region.roads).filter(([n]) => n !== 'camillien');
const seen = new Set();
const ways = [];
const nodes = [];
for (const [, line] of lines) {
  const pts = resample(line, 60);
  for (let i = 0; i < pts.length; i += 40) {
    const chunk = pts.slice(i, i + 41);
    if (chunk.length < 2) continue;
    const c = chunk.map(toLatLon).map(([a, o]) => `${a.toFixed(6)},${o.toFixed(6)}`).join(',');
    const els = await overpass(`(way(around:60,${c})["highway"~"^(${Object.keys(WIDTH_M).join('|')})$"];node(around:30,${c})["highway"~"^(traffic_signals|stop)$"];);out tags geom;`);
    for (const el of els) {
      if (seen.has(el.type + el.id)) continue;
      seen.add(el.type + el.id);
      if (el.type === 'way' && el.geometry) ways.push({ tags: el.tags, pts: el.geometry.map((g) => toLocal([g.lon, g.lat])) });
      else if (el.type === 'node') nodes.push({ kind: el.tags.highway, p: toLocal([el.lon, el.lat]) });
    }
    await wait(500);
  }
}

/** Le point de la ligne à l'abscisse `s`. */
function footAt(line, s) {
  let s0 = 0;
  for (let i = 1; i < line.length; i++) {
    const len = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    if (s <= s0 + len || i === line.length - 1) {
      const t = len ? Math.min(1, (s - s0) / len) : 0;
      return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t];
    }
    s0 += len;
  }
}

/** La rue, avec un point à chaque endroit où elle traverse le circuit entre deux de ses points. */
function withCrossings(pts, line) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [dx, dz] = [pts[i][0] - ax, pts[i][1] - az];
    const hits = [];
    for (let k = 1; k < line.length; k++) {
      const [cx, cz] = line[k - 1];
      const [ex, ez] = [line[k][0] - cx, line[k][1] - cz];
      const den = dx * ez - dz * ex;
      if (!den) continue;
      const t = ((cx - ax) * ez - (cz - az) * ex) / den;
      const u = ((cx - ax) * dz - (cz - az) * dx) / den;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) hits.push(t);
    }
    for (const t of hits.sort((a, b) => a - b)) out.push([ax + dx * t, az + dz * t]);
    out.push(pts[i]);
  }
  return out;
}

const key = (p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
/** La suite de la rue au-delà de son dernier point : un autre chemin du même nom qui y commence ou y finit. */
function onward(way, end, used) {
  for (const next of ways) {
    if (used.has(next) || next.tags.name !== way.tags.name) continue;
    if (key(next.pts[0]) === key(end)) return { way: next, pts: next.pts.slice(1) };
    if (key(next.pts[next.pts.length - 1]) === key(end)) return { way: next, pts: next.pts.slice(0, -1).reverse() };
  }
}

/** Le bras qui part de l'axe en `foot`, passe par `way.pts[i]` et suit la rue dans le sens `step`, coupé à `REACH_M`. */
function armFrom(line, way, pts, i, step, foot) {
  const out = [foot];
  const used = new Set([way]);
  let cur = way;
  let rest = step > 0 ? pts.slice(i + 1) : pts.slice(0, i).reverse();
  if (project(line, pts[i]).dist > 1) rest = [pts[i], ...rest];
  for (;;) {
    for (const p of rest) {
      const prev = out[out.length - 1];
      const d0 = project(line, prev).dist;
      const d1 = project(line, p).dist;
      if (d1 >= REACH_M) {
        const t = d1 > d0 ? (REACH_M - d0) / (d1 - d0) : 1;
        out.push([prev[0] + (p[0] - prev[0]) * t, prev[1] + (p[1] - prev[1]) * t]);
        return out;
      }
      if (out.length > 1 && d1 < d0 - 1) return out; // elle revient vers le circuit
      out.push(p);
    }
    const next = onward(cur, out[out.length - 1], used);
    if (!next) return out;
    used.add((cur = next.way));
    rest = next.pts;
  }
}

const arms = [];
for (const [road, line] of lines) {
  let length = 0;
  for (let i = 1; i < line.length; i++) length += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  for (const way of ways) {
    const pts = withCrossings(way.pts, line);
    for (let i = 0; i < pts.length; i++) {
      const at = project(line, pts[i]);
      // Le point où la rue touche l'axe : plus proche que ses voisins.
      if (at.dist > TOUCH_M) continue;
      const d = [pts[i - 1], pts[i + 1]].map((p) => (p ? project(line, p).dist : Infinity));
      if (d[0] <= at.dist || d[1] < at.dist) continue;
      // Au-delà des bouts de la route, la rue prolonge le circuit : pas un débouché.
      if (at.s < 1 || at.s > length - 1) continue;
      for (const step of [-1, 1]) {
        const arm = armFrom(line, way, pts, i, step, footAt(line, at.s));
        if (arm.length < 2) continue;
        const end = arm[arm.length - 1];
        const far = project(line, end);
        if (far.dist < 20) continue;
        const sin = far.dist / Math.hypot(end[0] - arm[0][0], end[1] - arm[0][1]);
        if (sin < MIN_SIN) continue;
        const near = (kind, r) => nodes.some((n) => n.kind === kind && Math.hypot(n.p[0] - pts[i][0], n.p[1] - pts[i][1]) < r);
        arms.push({ road, s: at.s, side: Math.sign(far.offset), width: WIDTH_M[way.tags.highway], name: way.tags.name ?? '', signals: near('traffic_signals', 25), stop: near('stop', 30), pts: arm });
      }
    }
  }
}
// Un seul débouché par endroit et par côté : le plus large.
arms.sort((a, b) => a.road.localeCompare(b.road) || a.side - b.side || a.s - b.s);
const kept = [];
for (const arm of arms) {
  const last = kept[kept.length - 1];
  if (last && last.road === arm.road && last.side === arm.side && arm.s - last.s < MERGE_M) {
    const best = arm.width > last.width ? arm : last;
    kept[kept.length - 1] = { ...best, signals: arm.signals || last.signals, stop: arm.stop || last.stop };
  } else kept.push(arm);
}
for (const a of kept) console.log(`${a.road} ${Math.round(a.s)} m ${a.side > 0 ? 'g' : 'd'} ${a.name}${a.signals ? ' [feu]' : ''}${a.stop ? ' [arrêt]' : ''}`);
console.log(`${kept.length} débouchés`);

// Par bras : largeur, feu (1), arrêt (1), nombre de points, puis x, z de l'axe vers l'extérieur.
const flat = kept.flatMap((a) => [a.width, a.signals ? 1 : 0, a.stop ? 1 : 0, a.pts.length, ...a.pts.flatMap((p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10])]);
writeFileSync(
  OUT,
  `// Fichier produit par tools/routes/montreal-junctions.mjs : ne pas modifier à la main. © les contributeurs d'OpenStreetMap
// (ODbL). Plan local de Montréal (x vers l'est, z vers le sud, en m ; origine à la ligne d'arrivée). Par bras : largeur,
// feu, arrêt, nombre de points, puis les points, de l'axe du circuit vers l'extérieur.
export const MONTREAL_JUNCTIONS: readonly number[] = [${flat.join(',')}];
`,
);
