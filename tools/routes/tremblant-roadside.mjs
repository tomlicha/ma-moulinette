// Le bord des routes de Mont-Tremblant (docs/design/vraies-routes.md, « Le bord de la route »), relevé dans OpenStreetMap :
// les lignes à haute tension, la piste du P'tit Train du Nord, les limites de vitesse, les arrêts et feux sur le
// parcours, la chaussée d'en face de la 117 et les entrées de terrain (boîtes aux lettres).
//
//   node tools/routes/tremblant-roadside.mjs
//
// Écrit src/domain/course/courses/tremblant-roadside-data.ts (chargé avec la vue 3D seulement). © les contributeurs
// d'OpenStreetMap (ODbL).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { REGIONS, frameOf, lengthOf, overpass, project } from './landmarks-lib.mjs';
import { resample, simplify, wait } from './measured-roads.mjs';

const OUT = fileURLToPath(new URL('../../src/domain/course/courses/tremblant-roadside-data.ts', import.meta.url));
const region = REGIONS.tremblant;
const { toLatLon, toLocal } = frameOf(region);
const roads = region.roads;
const ll = (pts) => pts.map(toLatLon).map(([a, o]) => `${a.toFixed(6)},${o.toFixed(6)}`).join(',');
const local = (g) => toLocal([g.lon, g.lat]);
const nearestRoad = (p) => {
  let best = { road: '', s: 0, dist: Infinity, offset: 0 };
  for (const [name, line] of Object.entries(roads)) {
    const pr = project(line, p);
    if (pr.dist < best.dist) best = { road: name, ...pr };
  }
  return best;
};
const round = (pts) => pts.map(([x, z]) => [Math.round(x), Math.round(z)]);
const all = Object.values(roads).flatMap((l) => resample(l, 200));

/* Lignes à haute tension : à moins de 600 m d'une route, un pylône à chaque sommet. */
const powerEls = await overpass(`way(around:600,${ll(all)})["power"="line"];out tags geom;`);
const power = powerEls.filter((e) => e.geometry?.length >= 2).map((e) => round(e.geometry.map(local)));
console.log(`${power.length} lignes électriques, ${power.reduce((n, l) => n + l.length, 0)} pylônes`);
await wait(500);

/* Le P'tit Train du Nord : l'ancienne voie ferrée devenue piste cyclable, à moins de 500 m d'une route. */
const trailEls = await overpass(
  `(way(around:500,${ll(all)})["name"~"P'tit Train du Nord|Petit Train du Nord"];way(around:500,${ll(all)})["railway"="abandoned"];);out tags geom;`,
);
const trail = trailEls.filter((e) => e.geometry?.length >= 2).map((e) => round(simplify(e.geometry.map(local), 4)));
console.log(`P'tit Train du Nord : ${trail.length} tronçons, ${Math.round(trail.reduce((n, l) => n + lengthOf(l), 0))} m`);
await wait(500);

/* Limites de vitesse : la `maxspeed` de la voie sous le tracé, et chaque changement. */
const speeds = [];
for (const [name, line] of Object.entries(roads)) {
  const ways = await overpass(`way(around:8,${ll(resample(line, 60))})[highway][maxspeed];out tags geom;`);
  const geoms = ways.map((w) => ({ kmh: Number.parseInt(w.tags.maxspeed, 10), line: w.geometry.map(local) })).filter((w) => w.kmh > 0);
  let prev = 0;
  let since = 0;
  for (const p of resample(line, 20)) {
    let best = null;
    let bd = 8;
    for (const g of geoms) {
      const d = project(g.line, p).dist;
      if (d < bd) [bd, best] = [d, g];
    }
    const s = project(line, p).s;
    if (!best || best.kmh === prev) continue;
    // Une limite tenue moins de 150 m (un carrefour, un pont) ne compte pas.
    if (speeds.length && speeds[speeds.length - 1].road === name && s - since < 150) speeds.pop();
    prev = best.kmh;
    since = s;
    speeds.push({ road: name, s: Math.round(s), kmh: best.kmh });
  }
  await wait(500);
}
console.log(`limites de vitesse : ${speeds.map((v) => `${v.road}@${v.s}:${v.kmh}`).join(' ')}`);

/* Arrêts et feux sur le parcours. */
const stopEls = await overpass(`node(around:10,${ll(all)})["highway"~"^(stop|traffic_signals)$"];out;`);
const stops = stopEls
  .map((n) => ({ kind: n.tags.highway === 'stop' ? 'stop' : 'lights', ...nearestRoad(local(n)) }))
  .filter((n) => n.dist < 10)
  .map((n) => ({ road: n.road, s: Math.round(n.s), kind: n.kind }));
console.log(`arrêts et feux sur le parcours : ${stops.length}`);
await wait(500);

/* La chaussée d'en face de la 117 : les voies `trunk` à sens unique qui ne sont pas la nôtre. */
const l117 = roads.route117;
const trunkEls = await overpass(`way(around:80,${ll(resample(l117, 60))})["highway"="trunk"];out tags geom;`);
const opposite = [];
for (const w of trunkEls) {
  const pts = w.geometry.map(local);
  const off = pts.map((p) => project(l117, p).dist);
  // Une chaussée à part : tous ses points à plus de 12 m de la nôtre.
  if (off.some((d) => d < 12)) continue;
  opposite.push({ line: round(simplify(pts, 3)), lanes: Number.parseInt(w.tags.lanes, 10) || 2 });
}
console.log(`117, chaussée d'en face : ${opposite.length} tronçons, ${Math.round(opposite.reduce((n, o) => n + lengthOf(o.line), 0))} m`);
await wait(500);

/* Entrées de terrain : un chemin d'accès (`service`, `track`) qui part de la route ; une boîte aux lettres à son bout. */
const mail = [];
for (const name of ['ryan', 'route117', 'duplessis']) {
  const line = roads[name];
  const ways = await overpass(`way(around:15,${ll(resample(line, 60))})["highway"~"^(service|track)$"];out tags geom;`);
  for (const w of ways) {
    if (/^(parking_aisle|drive-through|alley)$/.test(w.tags.service ?? '')) continue;
    const ends = [w.geometry[0], w.geometry[w.geometry.length - 1]].map(local);
    const at = ends.map((p) => project(line, p)).sort((a, b) => a.dist - b.dist)[0];
    if (at.dist > 15) continue;
    mail.push({ road: name, s: Math.round(at.s), side: at.offset > 0 ? 1 : -1 });
  }
  await wait(500);
}
console.log(`entrées de terrain : ${mail.length}`);

const flat = (pts) => `[${pts.map(([x, z]) => `${x},${z}`).join(',')}]`;
const q = (s) => `'${s}'`;
writeFileSync(
  OUT,
  `// Fichier produit par tools/routes/tremblant-roadside.mjs : ne pas modifier à la main. © les contributeurs d'OpenStreetMap
// (ODbL). Plan local de Mont-Tremblant (x vers l'est, z vers le sud, en m) ; \`road\` et \`s\` : route mesurée et abscisse.

/** Lignes à haute tension : un pylône à chaque point (x, z à plat). */
export const TREMBLANT_POWER: readonly (readonly number[])[] = [
${power.map((l) => `  ${flat(l)},`).join('\n')}
];

/** La piste du P'tit Train du Nord (ancienne voie ferrée), par tronçons (x, z à plat). */
export const TREMBLANT_TRAIL: readonly (readonly number[])[] = [
${trail.map((l) => `  ${flat(l)},`).join('\n')}
];

/** Limite de vitesse à partir de l'abscisse \`s\`, en km/h. */
export const TREMBLANT_SPEEDS: readonly { road: string; s: number; kmh: number }[] = [
${speeds.map((v) => `  { road: ${q(v.road)}, s: ${v.s}, kmh: ${v.kmh} },`).join('\n')}
];

/** Arrêts et feux sur le parcours. */
export const TREMBLANT_STOPS: readonly { road: string; s: number; kind: 'stop' | 'lights' }[] = [
${stops.map((v) => `  { road: ${q(v.road)}, s: ${v.s}, kind: ${q(v.kind)} },`).join('\n')}
];

/** La chaussée d'en face de la 117 (x, z à plat) et son nombre de voies. */
export const TREMBLANT_OPPOSITE: readonly { line: readonly number[]; lanes: number }[] = [
${opposite.map((o) => `  { line: ${flat(o.line)}, lanes: ${o.lanes} },`).join('\n')}
];

/** Entrées de terrain : une boîte aux lettres à l'abscisse \`s\`, côté \`side\` (1 à gauche dans le sens du tracé). */
export const TREMBLANT_MAILBOXES: readonly { road: string; s: number; side: 1 | -1 }[] = [
${mail.map((m) => `  { road: ${q(m.road)}, s: ${m.s}, side: ${m.side} },`).join('\n')}
];
`,
);
console.log(`Écrit ${OUT}`);
