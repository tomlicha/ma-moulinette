// Repères des vraies routes (docs/design/vraies-routes.md, « Repères ») : ce qui borde la route et l'allure de la
// chaussée, relevés dans OpenStreetMap, rien d'inventé.
//
//   node tools/routes/landmarks.mjs
//
// 1. Sites : chaque bâtiment ou monument est désigné par son identifiant OSM (relevé à la main, nom recoupé). Le script
//    lit sa position (le nœud, ou le centre du chemin ou de la relation) et la rattache à sa route : abscisse le long du
//    tracé mesuré, écart à l'axe. Au-delà de `MAX_OFFSET_M`, il refuse.
// 2. Panneaux d'entrée de commune : là où la route passe d'une commune à l'autre (limites administratives de niveau 8,
//    lues tous les `BOUNDARY_STEP_M` le long du tracé), un panneau au nom de la commune où l'on entre.
// 3. Tronçons : la classe de la voie OSM sous chaque point du tracé (tous les 20 m) donne l'allure de la chaussée, par une
//    règle propre à chaque route (`CHARACTER`) ; les bouts de moins de `MIN_RUN_M` sont rendus à leurs voisins.
//
// Écrit src/domain/course/courses/landmarks-data.ts. © les contributeurs d'OpenStreetMap (ODbL).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { REGIONS, centerOf, frameOf, lengthOf, overpass, project } from './landmarks-lib.mjs';
import { resample, wait } from './measured-roads.mjs';

const OUT = fileURLToPath(new URL('../../src/domain/course/courses/landmarks-data.ts', import.meta.url));
const MAX_OFFSET_M = 420;
const BOUNDARY_STEP_M = 25;
/** Passage minimal dans une commune pour qu’il ait son panneau, en m. */
const MIN_COMMUNE_M = 600;
const CLASS_STEP_M = 20;
const MIN_RUN_M = 100;

/**
 * Les sites, par région et par route : identifiant OSM, nom affiché, modèle. Les noms sont ceux d'OSM, recoupés
 * (docs/design/vraies-routes.md, « Sources des repères »).
 */
const SITES = {
  alpe: [
    // La Garde, au virage 16 : l'église du hameau, au bord de la route.
    { road: 'd211', osm: 'way/219664661', name: 'Église Saint-Pierre de La Garde', model: 'church' },
    // Le virage de Saint-Ferréol (OSM, node/1092674892) : l'église sur son replat, le virage des Hollandais.
    { road: 'd211', osm: 'way/613776579', name: 'Église Saint-Ferréol', model: 'chapel' },
    { road: 'd211', osm: 'way/105756495', name: 'Église Sainte-Anne de Huez', model: 'church' },
    // Au sommet, avenue du Rif Nel : la stèle des vainqueurs d'étape.
    { road: 'd211', osm: 'node/13252297953', name: 'Les vainqueurs de l’Alpe', model: 'monument' },
  ],
  montreal: [
    { road: 'parc', osm: 'way/143352036', name: 'Monument George-Étienne-Cartier', model: 'monument' },
    { road: 'camillien', osm: 'way/410948563', name: 'Belvédère Camillien-Houde', model: 'viewpoint' },
    { road: 'camillien', osm: 'node/1330276952', name: 'Croix du mont Royal', model: 'cross' },
    { road: 'polytechnique', osm: 'relation/6275154', name: 'Oratoire Saint-Joseph', model: 'dome' },
    { road: 'polytechnique', osm: 'way/4637289', name: 'Pavillon Roger-Gaudry', model: 'tower' },
    { road: 'polytechnique', osm: 'relation/17696790', name: 'Polytechnique Montréal', model: 'campus' },
    { road: 'pagnuelo', osm: 'relation/34365', name: 'Pavillon Marie-Victorin', model: 'campus' },
  ],
  tremblant: [
    // La chapelle du village piéton de la station, place Saint-Bernard.
    { road: 'station', osm: 'way/287955425', name: 'Chapelle Saint-Bernard', model: 'chapel' },
    // Saint-Jovite, rue Saint-Jovite : le monument Ironman et l'église de la paroisse.
    { road: 'jovite', osm: 'node/11860852248', name: 'Monument Ironman', model: 'monument' },
    { road: 'jovite', osm: 'node/2382543838', name: 'Église de Saint-Jovite', model: 'church' },
  ],
};

/**
 * Style des panneaux d'entrée de commune, par région. Montréal n'en a pas : tout le circuit est dans la ville de
 * Montréal (Outremont n'en est qu'un arrondissement), et la relation de la ville est trop lourde pour Overpass.
 */
const ENTRY = { alpe: 'entry-fr', montreal: null, tremblant: 'entry-qc' };

const speed = (t) => Number.parseInt(t.maxspeed ?? '', 10);
/**
 * L'allure de la chaussée selon la voie OSM sous le tracé, par route ; `null` : la route ordinaire du monde.
 * - `highway` : voie rapide (`trunk`, `motorway`) ; `ramp` : sa bretelle.
 * - `town` : rue de ville ou de village (trottoirs, poteaux) ;
 * - `country` : route de campagne, sans ligne de rive, accotement de gravier.
 * - `park` : route de parc sous les arbres.
 */
const town = (t) => speed(t) <= 50 || /^(Rue|Avenue|Boulevard|Chemin de la Forêt|Chemin des Voyageurs)\b/.test(t.name ?? '');
/** Voie rapide ou bretelle d'après la classe OSM ; `undefined` sinon. */
const fast = (t) => (/^(trunk|motorway)$/.test(t.highway) ? 'highway' : /_link$/.test(t.highway) ? 'ramp' : undefined);
const CHARACTER = {
  alpe: {
    // Le Bourg et Huez (50 et 30 km/h), puis la station (la D 211F et ses avenues). Les « avenues » des lacets entre
    // La Garde et Huez, sans limite de vitesse, restent la route de montagne.
    d211: (t) => (speed(t) <= 50 || t.name === 'Rue de la Petite Rive' || (t.ref === 'D 211F' && /^(Route de l'Alpe|Avenue|Rond-Point)/.test(t.name ?? '')) ? 'town' : null),
  },
  montreal: {
    parc: () => 'town',
    // Le parc du mont Royal du pied au sommet : la forêt monte jusqu'en haut, même là où OSM note un trottoir.
    camillien: () => 'park',
    polytechnique: () => 'town',
    pagnuelo: () => 'town',
    parcBas: () => 'town',
  },
  tremblant: {
    station: (t) => (town(t) ? 'town' : null),
    ryan: (t) => fast(t) ?? (town(t) ? 'town' : null),
    // La 117 : voie rapide (`trunk`) de l'échangeur à la sortie de Labelle, ses bretelles.
    route117: (t) => fast(t) ?? (town(t) ? 'town' : null),
    jovite: (t) => fast(t) ?? (town(t) ? 'town' : null),
    // Le chemin Duplessis : une route de campagne.
    duplessis: (t) => (town(t) ? 'town' : 'country'),
  },
};

const coordList = (pts, toLatLon) => pts.map(toLatLon).map(([a, o]) => `${a.toFixed(6)},${o.toFixed(6)}`).join(',');

async function sitesOf(regionId) {
  const region = REGIONS[regionId];
  const { toLocal } = frameOf(region);
  const list = SITES[regionId];
  const q = list.map((s) => { const [type, id] = s.osm.split('/'); return `${type}(${id});`; }).join('');
  const els = await overpass(`(${q});out center tags;`);
  return list.map((site) => {
    const el = els.find((e) => `${e.type}/${e.id}` === site.osm);
    if (!el) throw new Error(`${site.osm} (${site.name}) introuvable dans OSM`);
    const [lat, lon] = centerOf(el);
    const p = toLocal([lon, lat]);
    const line = region.roads[site.road];
    const pr = project(line, p);
    if (pr.dist > MAX_OFFSET_M) throw new Error(`${site.name} : à ${pr.dist.toFixed(0)} m de la route ${site.road}`);
    console.log(`  ${site.road} ${pr.s.toFixed(0).padStart(6)} m ${pr.offset.toFixed(0).padStart(5)} m  ${site.name} (${site.osm} « ${el.tags?.name ?? ''} »)`);
    return { ...site, s: Math.round(pr.s), x: Math.round(p[0]), z: Math.round(p[1]) };
  });
}

/**
 * Communes (limites administratives de niveau 8) autour des points `latlons` : chacune avec ses segments de frontière
 * (chemins « outer » de la relation), en [lat, lon]. Un point est dans la commune si une demi-droite issue de lui coupe
 * un nombre impair de ses segments : l'ordre des chemins n'importe pas.
 */
async function communes(latlons) {
  const lats = latlons.map((p) => p[0]);
  const lons = latlons.map((p) => p[1]);
  const box = [Math.min(...lats) - 0.01, Math.min(...lons) - 0.01, Math.max(...lats) + 0.01, Math.max(...lons) + 0.01].map((v) => v.toFixed(5));
  const rels = await overpass(`rel["boundary"="administrative"]["admin_level"="8"](${box.join(',')});out geom;`);
  const areas = rels.map((r) => ({
    name: r.tags.name,
    segs: r.members.filter((m) => m.type === 'way' && m.role !== 'inner' && m.geometry).flatMap((m) => m.geometry.slice(1).map((g, k) => [m.geometry[k], g])),
  }));
  const inside = ([lat, lon], segs) => {
    let odd = false;
    for (const [a, b] of segs) {
      if (a.lat > lat !== b.lat > lat && lon < a.lon + ((lat - a.lat) * (b.lon - a.lon)) / (b.lat - a.lat)) odd = !odd;
    }
    return odd;
  };
  return latlons.map((p) => areas.find((a) => inside(p, a.segs))?.name ?? '');
}

async function entriesOf(regionId) {
  if (!ENTRY[regionId]) return [];
  const region = REGIONS[regionId];
  const { toLatLon } = frameOf(region);
  const out = [];
  for (const [road, line] of Object.entries(region.roads)) {
    const L = lengthOf(line);
    const pts = resample(line, BOUNDARY_STEP_M);
    const names = await communes(pts.map(toLatLon));
    // Une route en lacets longe parfois une limite et la passe et repasse (le Bourg-d'Oisans et La Garde) : un passage
    // de moins de `MIN_COMMUNE_M` dans une commune ne compte pas, on reste dans celle d'avant.
    const minPts = Math.ceil(MIN_COMMUNE_M / BOUNDARY_STEP_M);
    for (let changed = true; changed; ) {
      changed = false;
      for (let i = 1; i < names.length; ) {
        let j = i;
        while (j < names.length && names[j] === names[i]) j++;
        if (names[i] !== names[i - 1] && j < names.length && j - i < minPts) {
          names.fill(names[i - 1], i, j);
          changed = true;
        }
        i = j;
      }
    }
    for (let i = 1; i < pts.length; i++) {
      if (!names[i] || !names[i - 1] || names[i] === names[i - 1]) continue;
      const s = Math.round(project(line, pts[i]).s - BOUNDARY_STEP_M / 2);
      // Pas dans la zone d'un carrefour : le panneau se dresse hors des 40 premiers et derniers mètres.
      const at = Math.min(Math.max(s, 40), Math.round(L) - 40);
      console.log(`  ${road} ${String(at).padStart(6)} m  ${names[i - 1]} → ${names[i]}`);
      out.push({ road, s: at, model: ENTRY[regionId], name: names[i], back: names[i - 1] });
    }
  }
  return out;
}

async function stretchesOf(regionId) {
  const region = REGIONS[regionId];
  const { toLatLon, toLocal } = frameOf(region);
  const out = [];
  for (const [road, line] of Object.entries(region.roads)) {
    const rule = CHARACTER[regionId][road];
    if (!rule) continue;
    const L = lengthOf(line);
    const ways = await overpass(`way(around:8,${coordList(resample(line, 60), toLatLon)})[highway];out tags geom;`);
    const geoms = ways.map((w) => ({ tags: w.tags, line: w.geometry.map((g) => toLocal([g.lon, g.lat])) }));
    // Une voie par point, la plus proche : les ponts et les bouts de service sous le tracé sont gommés ensuite.
    const runs = [];
    for (const p of resample(line, CLASS_STEP_M)) {
      const s = project(line, p).s;
      let best = null;
      let bd = Infinity;
      for (const g of geoms) {
        const d = project(g.line, p).dist;
        if (d < bd) [bd, best] = [d, g];
      }
      // Un chemin de service ou un sentier croisé n'est pas la route : on garde l'allure d'avant.
      const minor = !best || /^(service|footway|path|cycleway|track)$/.test(best.tags.highway) && runs.length && !/^Chemin de (la Tour|Polytechnique|la Rampe)$/.test(best.tags.name ?? '');
      const c = minor ? runs[runs.length - 1].c : rule(best.tags);
      if (runs.length && runs[runs.length - 1].c === c) runs[runs.length - 1].to = s;
      else runs.push({ c, from: runs.length ? runs[runs.length - 1].to : 0, to: s });
    }
    runs[runs.length - 1].to = L;
    // Les bouts trop courts reviennent au plus long de leurs voisins.
    for (let changed = true; changed; ) {
      changed = false;
      for (let i = 0; i < runs.length; i++) {
        const r = runs[i];
        if (r.to - r.from >= MIN_RUN_M || runs.length === 1) continue;
        const prev = runs[i - 1];
        const next = runs[i + 1];
        const into = !prev ? next : !next ? prev : prev.to - prev.from >= next.to - next.from ? prev : next;
        if (into === prev) prev.to = r.to;
        else next.from = r.from;
        runs.splice(i, 1);
        changed = true;
        break;
      }
      for (let i = 1; i < runs.length; i++) {
        if (runs[i].c !== runs[i - 1].c) continue;
        runs[i - 1].to = runs[i].to;
        runs.splice(i, 1);
        changed = true;
        break;
      }
    }
    for (const r of runs) {
      console.log(`  ${road} ${String(Math.round(r.from)).padStart(6)} → ${String(Math.round(r.to)).padStart(6)} m  ${r.c ?? '—'}`);
      if (r.c) out.push({ road, from: Math.round(r.from), to: Math.round(r.to), character: r.c });
    }
    await wait(1000);
  }
  return out;
}

/** Régions dont on relève les ponts (Mont-Tremblant : la rivière du Diable et ses affluents). */
const BRIDGES = new Set(['tremblant']);

/**
 * Les ponts de chaque route : les voies OSM `bridge` qui la portent (même tracé à 15 m près, de la classe d'une
 * chaussée : pas les passerelles, pistes cyclables ni sentiers qui la longent ou la croisent).
 */
async function bridgesOf(regionId) {
  if (!BRIDGES.has(regionId)) return [];
  const region = REGIONS[regionId];
  const { toLatLon, toLocal } = frameOf(region);
  const out = [];
  for (const [road, line] of Object.entries(region.roads)) {
    const ways = await overpass(`way(around:12,${coordList(resample(line, 60), toLatLon)})["bridge"]["bridge"!="no"]["highway"];out tags geom;`);
    for (const w of ways) {
      if (/^(footway|path|cycleway|track|service|steps|bridleway)$/.test(w.tags.highway)) continue;
      const ss = w.geometry.map((g) => project(line, toLocal([g.lon, g.lat])));
      if (Math.max(...ss.map((x) => x.dist)) > 15) continue;
      const from = Math.round(Math.min(...ss.map((x) => x.s)));
      const to = Math.round(Math.max(...ss.map((x) => x.s)));
      const name = w.tags['bridge:name'] ?? (/^Pont /.test(w.tags.name ?? '') ? w.tags.name : '');
      console.log(`  ${road} ${String(from).padStart(6)} → ${String(to).padStart(6)} m  pont ${name} (way/${w.id})`);
      out.push({ road, from, to, name, osm: `way/${w.id}` });
    }
  }
  return out.sort((a, b) => a.road.localeCompare(b.road) || a.from - b.from);
}

const data = {};
const DONE = ['alpe', 'montreal', 'tremblant'];
for (const id of DONE) {
  console.log(`\n== ${id}`);
  const sites = await sitesOf(id);
  const entries = await entriesOf(id);
  const stretches = await stretchesOf(id);
  const bridges = await bridgesOf(id);
  data[id] = { sites, entries, stretches, bridges };
}

const q = (s) => `'${s.replace(/'/g, '’')}'`;
/** Une liste TypeScript, un élément par ligne ; `[]` si elle est vide. */
const list = (items, fmt, note = () => '') => (items.length ? `[\n${items.map((x) => `      ${fmt(x)},${note(x)}`).join('\n')}\n    ]` : '[]');
writeFileSync(
  OUT,
  `// Fichier produit par tools/routes/landmarks.mjs : ne pas modifier à la main. © les contributeurs d'OpenStreetMap (ODbL).
import type { RoadCharacter, SiteModel } from '../network';

/**
 * Un site au bord d'une route mesurée : sa position dans le plan local de la région (x vers l'est, z vers le sud, en
 * m) et son abscisse le long du tracé mesuré de la route \`road\`. En commentaire, l'élément OpenStreetMap d'où viennent
 * la position et le nom (hors du code chargé au lancement, dont le poids est compté).
 */
export interface MeasuredSite {
  road: string;
  s: number;
  x: number;
  z: number;
  name: string;
  model: SiteModel;
}

/** Panneau d'entrée de commune, à l'abscisse \`s\` : \`name\` dans le sens du tracé, \`back\` dans l'autre. */
export interface MeasuredEntry {
  road: string;
  s: number;
  model: SiteModel;
  name: string;
  back: string;
}

/** Allure de la chaussée de \`from\` à \`to\` le long du tracé mesuré. */
export interface MeasuredStretch {
  road: string;
  from: number;
  to: number;
  character: RoadCharacter;
}

/** Un pont de \`from\` à \`to\` le long du tracé mesuré, et son nom s'il en a un. */
export interface MeasuredBridge {
  road: string;
  from: number;
  to: number;
  name: string;
}

export interface MeasuredLandmarks {
  sites: MeasuredSite[];
  entries: MeasuredEntry[];
  stretches: MeasuredStretch[];
  bridges: MeasuredBridge[];
}

export const REAL_LANDMARKS: Record<${Object.keys(data).map(q).join(' | ')}, MeasuredLandmarks> = {
${Object.entries(data)
  .map(
    ([id, d]) => `  ${id}: {
    sites: ${list(d.sites, (s) => `{ road: ${q(s.road)}, s: ${s.s}, x: ${s.x}, z: ${s.z}, name: ${q(s.name)}, model: ${q(s.model)} }`, (s) => ` // ${s.osm}`)},
    entries: ${list(d.entries, (e) => `{ road: ${q(e.road)}, s: ${e.s}, model: ${q(e.model)}, name: ${q(e.name)}, back: ${q(e.back)} }`)},
    stretches: ${list(d.stretches, (t) => `{ road: ${q(t.road)}, from: ${t.from}, to: ${t.to}, character: ${q(t.character)} }`)},
    bridges: ${list(d.bridges, (b) => `{ road: ${q(b.road)}, from: ${b.from}, to: ${b.to}, name: ${q(b.name)} }`, (b) => ` // ${b.osm}`)},
  },`,
  )
  .join('\n')}
};
`,
);
console.log(`\nÉcrit ${OUT}`);
