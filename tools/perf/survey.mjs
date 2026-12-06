/**
 * Tour des cartes : chaque parcours mesuré à l'arrêt en plusieurs points de sa longueur, par `run-bench.mjs`, pour les
 * classer du plus lent au plus rapide. Serveur de dev lancé (`PORT`) ; le premier passage, faussé par Vite, est jeté.
 *
 *   PORT=5393 node tools/perf/survey.mjs [fichier.json] [secondes] [largeur] [hauteur] [requête en plus]
 *
 * `ONLY=montreal,col` limite le tour ; `AT=0.2,0.6` choisit les points (parts de la longueur).
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

/** Longueurs en m (`WORLDS.courseStats`). */
const COURSES = { col: 15990, rive: 9246, velodrome: 503, 'arc-en-ciel': 20489, 'alpe-dhuez': 29279, tremblant: 90680, montreal: 12564 };
const [out = '', seconds = '8', width = '1920', height = '960', extra = ''] = process.argv.slice(2);
const only = process.env.ONLY?.split(',') ?? Object.keys(COURSES);
const points = (process.env.AT ?? '0.02,0.2,0.4,0.6,0.8').split(',').map(Number);

function bench(query) {
  const text = execFileSync(process.execPath, ['tools/perf/run-bench.mjs', query, '1', width, height], { encoding: 'utf8', timeout: 240_000 });
  return JSON.parse(text.split('\n').find((line) => line.startsWith('{')));
}

bench(`course=${only[0]}&seconds=2&speed=0`);
const rows = [];
for (const course of only) {
  for (const at of points) {
    const from = Math.round(COURSES[course] * at);
    try {
      const r = bench(`course=${course}&from=${from}&speed=0&seconds=${seconds}${extra && `&${extra}`}`);
      const row = { course, from, fps: r.fps, p95: r.p95, drawCalls: r.drawCalls, ktris: Math.round(r.triangles / 1000), cpu50: r.cpuFrame50, compileMs: r.compileMs, firstFrameMs: r.firstFrameMs, blockedMs: r.startupBlockedMs };
      rows.push(row);
      console.log(JSON.stringify(row));
    } catch (e) {
      console.log(`${course} à ${from} m : échec (${e.message.split('\n')[0]})`);
    }
    if (out) writeFileSync(out, JSON.stringify(rows, null, 1));
  }
}
console.log('\ncarte           pire i/s   médiane i/s   appels   ktriangles   cpu ms');
const median = (v) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
const table = only
  .map((course) => ({ course, r: rows.filter((x) => x.course === course) }))
  .filter((x) => x.r.length)
  .map(({ course, r }) => ({ course, worst: Math.min(...r.map((x) => x.fps)), med: median(r.map((x) => x.fps)), draws: median(r.map((x) => x.drawCalls)), tris: median(r.map((x) => x.ktris)), cpu: median(r.map((x) => x.cpu50)) }))
  .sort((a, b) => a.med - b.med);
for (const t of table) console.log(`${t.course.padEnd(16)}${String(t.worst).padStart(8)}${String(t.med).padStart(14)}${String(t.draws).padStart(9)}${String(t.tris).padStart(13)}${String(t.cpu).padStart(9)}`);
