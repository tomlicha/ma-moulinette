// Les dépanneurs, cafés et restos le long du circuit de Montréal (docs/superpowers/specs/2026-12-24-montreal-signatures-design.md),
// relevés dans OpenStreetMap : leur place et leur sorte seulement, jamais leur nom.
//
//   node tools/routes/montreal-shops.mjs
//
// Écrit src/domain/course/courses/montreal-shops-data.ts (chargé avec la vue 3D seulement). © les contributeurs
// d'OpenStreetMap (ODbL). La côte Camillien-Houde, dans le parc, n'est pas balayée.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { REGIONS, frameOf, overpass, project } from './landmarks-lib.mjs';
import { resample, wait } from './measured-roads.mjs';

const OUT = fileURLToPath(new URL('../../src/domain/course/courses/montreal-shops-data.ts', import.meta.url));
/** Un commerce plus loin que cela du circuit ne se voit pas, en m. */
const REACH_M = 40;
/** 0 dépanneur, 1 café, 2 resto. */
const KINDS = { convenience: 0, cafe: 1, pastry: 1, bakery: 1, chocolate: 1, ice_cream: 1, restaurant: 2, fast_food: 2, bar: 2, pub: 2 };

const region = REGIONS.montreal;
const { toLatLon, toLocal } = frameOf(region);
const found = new Map();
for (const [name, line] of Object.entries(region.roads)) {
  if (name === 'camillien') continue;
  const pts = resample(line, 60);
  for (let i = 0; i < pts.length; i += 40) {
    const chunk = pts.slice(i, i + 41);
    if (chunk.length < 2) continue;
    const c = chunk.map(toLatLon).map(([a, o]) => `${a.toFixed(6)},${o.toFixed(6)}`).join(',');
    const els = await overpass(`(nwr(around:${REACH_M},${c})["shop"~"^(convenience|pastry|bakery|chocolate)$"];nwr(around:${REACH_M},${c})["amenity"~"^(cafe|restaurant|fast_food|ice_cream|bar|pub)$"];);out tags center;`);
    for (const el of els) {
      const at = el.center ?? el;
      const p = toLocal([at.lon, at.lat]);
      const kind = KINDS[el.tags.shop] ?? KINDS[el.tags.amenity];
      if (kind !== undefined && project(line, p).dist <= REACH_M) found.set(el.type + el.id, [Math.round(p[0]), Math.round(p[1]), kind]);
    }
    await wait(500);
  }
}
const shops = [...found.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
writeFileSync(
  OUT,
  `// Écrit par tools/routes/montreal-shops.mjs, ne pas modifier à la main. © les contributeurs d'OpenStreetMap (ODbL).\n/** Commerces du circuit : x, z (mètres de la région) et sorte (0 dépanneur, 1 café, 2 resto). */\nexport const MONTREAL_SHOPS: readonly (readonly [number, number, number])[] = ${JSON.stringify(shops)};\n`,
);
console.log(`${shops.length} commerces`, [0, 1, 2].map((k) => shops.filter((s) => s[2] === k).length).join(' / '));
