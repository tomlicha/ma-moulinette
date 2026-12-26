// Ce qui est dessiné, et non seulement voulu : le peloton passé dans les voies (`GroupFormation` puis `Traffic`).
import { describe, expect, it } from 'vitest';
import type { PackZone } from '../../domain/group/effort-zone';
import type { Workout } from '../../domain/workout/model';
import type { RemoteRiderView } from '../../infra/net/world-client';
import { IN_FRAME_M } from '../core/chase-pack';
import { GroupFormation } from './group-formation';
import { Traffic } from './traffic';

const DT = 1 / 30;
const pointAt = (d: number) => ({ x: d, y: 0, z: 0, heading: 0, edgeId: 'e', d });
const workout = (ftp: number): Workout => ({ name: 'x', steps: [{ kind: 'steady', durationS: 3600, target: { kind: 'ftp', from: ftp, to: ftp } }], messages: [], warnings: [] });
const member = (slot: number, d: number, rank: number, zone?: PackZone) =>
  ({ slot, name: `n${slot}`, d, point: pointAt(d), gradePct: 0, speedMs: 8, cadenceRpm: 80, powerW: 150, riding: true, figure: 'm', sport: 'bike', outfit: {}, activity: 'group', groupRank: rank, zone }) as unknown as RemoteRiderView;

/** Les places changent à 40 s et à 80 s : on laisse à chacun le temps de rejoindre la sienne avant de juger les relais. */
const zoneAt = (t: number, i: number): PackZone => (t < 40 || t >= 80 ? 'pack' : (['front', 'back', 'pack'] as const)[i % 3]!);
const changing = (t: number) => (t >= 40 && t < 60) || (t >= 80 && t < 105);

/**
 * Fait rouler `n` membres (moi de rang `self`) et relève, au pire, combien de temps d'affilée dure chaque défaut : hors
 * des changements de place (`overlapS`, `hiddenS`), et sur toute la sortie (`changeOverlapS`, `changeHiddenS`).
 */
function ride(n: number, self: number, ftp: number, zones?: typeof zoneAt, startS = 0) {
  const formation = new GroupFormation();
  const traffic = new Traffic(-1.6);
  const w = workout(ftp);
  const lasting = new Map<string, number>();
  let overlapS = 0;
  let hiddenS = 0;
  let changeOverlapS = 0;
  let changeHiddenS = 0;
  let dist = 500;
  for (let t = 0; t < 130; t += DT) {
    const riders = Array.from({ length: n }, (_, i) => i).filter((i) => i !== self).map((i) => member(i + 1, dist, i, zones?.(t, i)));
    const out = formation.update(DT, riders, { dist, speedMs: 8, powerW: 200 }, { elapsedS: startS + t, selfRank: self, selfSlot: self + 1, workout: w, ftpW: 250, selfZone: zones?.(t, self) }, pointAt);
    const lanes = traffic.update(DT, { point: pointAt(dist), speedMs: 8, sideM: out.selfSideM }, out.riders);
    const all = [{ id: 0, along: 0, lane: lanes.self }, ...out.riders.map((r) => ({ id: r.slot, along: r.point.x - dist, lane: lanes.others.get(r.slot)! }))];
    const seen = new Set<string>();
    const held = (key: string) => {
      seen.add(key);
      const s = (lasting.get(key) ?? 0) + DT;
      lasting.set(key, s);
      return s;
    };
    for (const [i, a] of all.entries()) {
      // Au-delà du premier rang de derrière, ils sont dans le dos de la caméra : rien à voir.
      if (a.along < -IN_FRAME_M) continue;
      for (const b of all.slice(i + 1)) {
        if (b.along >= -IN_FRAME_M && Math.abs(a.along - b.along) < 1.6 && Math.abs(a.lane - b.lane) < 0.5) {
          const s = held(`o${a.id}/${b.id}`);
          changeOverlapS = Math.max(changeOverlapS, s);
          if (!zones || !changing(t)) overlapS = Math.max(overlapS, s);
        }
      }
    }
    for (const b of all.slice(1)) {
      if (b.along < -0.8 && b.along >= -IN_FRAME_M && Math.abs(b.lane - lanes.self) < 0.6) {
        const s = held(`h${b.id}`);
        changeHiddenS = Math.max(changeHiddenS, s);
        if (!zones || !changing(t)) hiddenS = Math.max(hiddenS, s);
      }
    }
    for (const key of lasting.keys()) if (!seen.has(key)) lasting.delete(key);
    dist += 8 * DT;
  }
  return { overlapS, hiddenS, changeOverlapS, changeHiddenS };
}

describe('le peloton tel qu’il est dessiné', () => {
  for (const n of [2, 3, 4, 8, 16]) {
    for (const ftp of [0.6, 0.75, 1]) {
      it(`${n} coureurs à ${ftp} : ni l’un dans l’autre pendant les relais, ni devant mon vélo`, () => {
        for (const self of [0, 1, n - 1]) {
          const { overlapS, hiddenS } = ride(n, self, ftp);
          expect(overlapS, `moi de rang ${self} : superposés ${overlapS.toFixed(1)} s`).toBeLessThan(0.4);
          expect(hiddenS, `moi de rang ${self} : masqué ${hiddenS.toFixed(1)} s`).toBeLessThan(1);
        }
      });
    }
  }
});

describe('le peloton dessiné, chacun à sa place selon son effort', () => {
  // Les relais tournent avec l'horloge du groupe : on change de place au départ, mais aussi bien plus tard.
  for (const n of [3, 4, 6, 8, 12, 16]) {
    for (const ftp of [0.6, 0.75, 1]) {
      it(`${n} coureurs à ${ftp} : les relais restent propres, les changements de place brefs`, () => {
        for (const startS of [0, 610, 1790])
          for (const self of [0, 1, n - 1]) {
            const out = ride(n, self, ftp, zoneAt, startS);
            const who = `moi de rang ${self}, départ à ${startS} s`;
            expect(out.overlapS, `${who} : superposés ${out.overlapS.toFixed(2)} s`).toBeLessThan(0.4);
            expect(out.hiddenS, `${who} : masqué ${out.hiddenS.toFixed(2)} s`).toBeLessThan(1);
            expect(out.changeOverlapS, `${who} : superposés en changeant ${out.changeOverlapS.toFixed(2)} s`).toBeLessThan(2);
            expect(out.changeHiddenS, `${who} : masqué en changeant ${out.changeHiddenS.toFixed(2)} s`).toBeLessThan(2);
          }
      }, 30_000);
    }
  }
});
