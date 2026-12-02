// Outils de tools/routes/landmarks.mjs : les tracés mesurés relus depuis leurs fichiers de données, et le projeté d'un
// point sur eux (route, abscisse, côté, écart).
import { ALPE_ORIGIN, ALPE_PLAN_X, ALPE_PLAN_Z, undelta } from '../../src/domain/course/courses/alpe-dhuez-data.ts';
import { MONTREAL_ORIGIN, MONTREAL_ROADS } from '../../src/domain/course/courses/montreal-data.ts';
import { TREMBLANT_ORIGIN, TREMBLANT_ROADS } from '../../src/domain/course/courses/tremblant-data.ts';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { UA, localFrame, wait } from './measured-roads.mjs';

/** Demi-mètres en écarts → mètres. */
const meters = (series) => undelta(series);

const measured = (roads) => Object.fromEntries(Object.entries(roads).map(([id, r]) => [id, meters(r.x).map((x, i) => [x, meters(r.z)[i]])]));

/** Les régions mesurées : origine du plan local et tracé de chaque route (x vers l'est, z vers le sud, en m). */
export const REGIONS = {
  alpe: { origin: ALPE_ORIGIN, roads: { d211: meters(ALPE_PLAN_X).map((x, i) => [x, meters(ALPE_PLAN_Z)[i]]) } },
  montreal: { origin: MONTREAL_ORIGIN, roads: measured(MONTREAL_ROADS) },
  tremblant: { origin: TREMBLANT_ORIGIN, roads: measured(TREMBLANT_ROADS) },
};

export function frameOf(region) {
  return localFrame(region.origin.lat, region.origin.lon);
}

/**
 * Projeté de `p` sur la ligne `line` : abscisse depuis son premier point, écart à l'axe (positif à gauche dans le sens
 * de la ligne, comme `sideOf` dans le rendu), distance.
 */
export function project(line, p) {
  let best = { s: 0, offset: 0, dist: Infinity };
  let s0 = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1];
    const [bx, bz] = line[i];
    const ex = bx - ax;
    const ez = bz - az;
    const len = Math.hypot(ex, ez);
    if (len > 0) {
      const t = Math.min(1, Math.max(0, ((p[0] - ax) * ex + (p[1] - az) * ez) / (len * len)));
      const qx = ax + ex * t;
      const qz = az + ez * t;
      const dist = Math.hypot(p[0] - qx, p[1] - qz);
      if (dist < best.dist) {
        // Gauche dans le sens de marche : z vers le sud, donc (ez, -ex) pointe à gauche.
        const cross = (p[0] - ax) * ez - (p[1] - az) * ex;
        best = { s: s0 + len * t, offset: Math.sign(cross || 1) * dist, dist };
      }
    }
    s0 += len;
  }
  return best;
}

export function lengthOf(line) {
  let L = 0;
  for (let i = 1; i < line.length; i++) L += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  return L;
}

/** Réponses d'Overpass déjà reçues, sur disque : une relance après une panne du serveur repart de là. */
const CACHE = join(tmpdir(), 'overpass-cache');
mkdirSync(CACHE, { recursive: true });

/** Requête Overpass (JSON), avec reprises et cache. */
export async function overpass(q) {
  const file = join(CACHE, `${createHash('sha1').update(q).digest('hex')}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const elements = await fetchOverpass(q);
  writeFileSync(file, JSON.stringify(elements));
  return elements;
}

async function fetchOverpass(q) {
  for (let tries = 0; ; tries++) {
    try {
      // Deux serveurs, à tour de rôle : le principal, souvent chargé, refuse parfois les requêtes lourdes (502, 504).
      const host = tries % 2 ? 'https://overpass-api.de/api/interpreter' : 'https://maps.mail.ru/osm/tools/overpass/api/interpreter';
      const res = await fetch(host, {
        method: 'POST',
        headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(`[out:json][timeout:90];${q}`)}`,
        // Une requête qui ne répond plus ne bloque pas le script : on la relance.
        signal: AbortSignal.timeout(180_000),
      });
      if (!res.ok) throw new Error(`Overpass : ${res.status}`);
      return (await res.json()).elements;
    } catch (err) {
      if (tries >= 9) throw err;
      await wait(10000 * (tries + 1));
    }
  }
}

/** Point de référence d'un élément OSM : le nœud, ou le centre d'un chemin ou d'une relation (`out center`). */
export const centerOf = (el) => (el.type === 'node' ? [el.lat, el.lon] : [el.center.lat, el.center.lon]);
