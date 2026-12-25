import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { placedBuildings } from './real-buildings';
import { TremblantGround } from './tremblant-spots';
import { tremblantVillage } from './tremblant-village';
import { WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const towns = layout.network.landmarks.flatMap((l) => (l.kind === 'stretch' && l.character === 'town' && l.edge.startsWith('tremblant') ? [l] : []));

/** La distance à l'axe du tronçon de ville le plus proche, et ce tronçon. */
function nearTown(x: number, z: number) {
  let best = { d: Infinity, edge: '', s: 0 };
  for (const t of towns) {
    const e = layout.network.edges.get(t.edge)!;
    for (let s = t.from; s <= t.to; s += 1) {
      const d = Math.hypot(e.pointAt(s).x - x, e.pointAt(s).z - z);
      if (d < best.d) best = { d, edge: t.edge, s };
    }
  }
  return best;
}

const village = (snow: number) => {
  const ground = new TremblantGround(layout);
  drain(tremblantVillage(ground, layout, () => snow));
  return ground.spots;
};
const summer = village(0);
const winter = village(1);
const count = (spots: typeof summer, part: string) => spots.filter((p) => p.part === part).length;

describe('la rue des villages de Tremblant', () => {
  it('ne garnit que les villages', () => {
    expect(summer.length).toBeGreaterThan(80);
    for (const p of [...summer, ...winter]) expect(nearTown(p.x, p.z).d).toBeLessThan(16);
  });

  it('borde les trottoirs de bacs à fleurs, des deux côtés, sans mordre sur la voie', () => {
    const tubs = summer.filter((p) => p.part === 'bush');
    expect(tubs.length).toBeGreaterThan(60);
    for (const p of tubs) expect(nearTown(p.x, p.z).d).toBeCloseTo(4.15, 0);
  });

  it('sort des terrasses au départ de la station et devant les bâtiments de Saint-Jovite, derrière le parapet', () => {
    const terraces = summer.filter((p) => p.part === 'terrace');
    expect(terraces.filter((p) => nearTown(p.x, p.z).edge === 'tremblant-station').length).toBeGreaterThanOrEqual(3);
    expect(terraces.filter((p) => nearTown(p.x, p.z).edge === 'tremblant-jovite').length).toBeGreaterThanOrEqual(5);
    for (const p of terraces) expect(nearTown(p.x, p.z).d).toBeGreaterThan(6);
  });

  it('laisse aux auvents la place entre la terrasse et le mur', () => {
    const terraces = summer.filter((p) => p.part === 'terrace');
    for (const p of terraces) {
      for (const b of placedBuildings()) {
        const u = (p.x - b.x) * Math.cos(b.angle) + (p.z - b.z) * Math.sin(b.angle);
        const v = (p.z - b.z) * Math.cos(b.angle) - (p.x - b.x) * Math.sin(b.angle);
        const toWall = Math.hypot(Math.max(0, Math.abs(u) - b.w / 2), Math.max(0, Math.abs(v) - b.d / 2));
        expect(toWall).toBeGreaterThan(1.1);
      }
    }
  });

  it('change avec la saison : vélos et fleurs l’été, skis et sapins l’hiver, terrasses rentrées', () => {
    expect(count(summer, 'bikerack')).toBeGreaterThan(10);
    expect(count(summer, 'skirack')).toBe(0);
    expect(count(winter, 'skirack')).toBeGreaterThan(10);
    expect(count(winter, 'firpot')).toBeGreaterThan(60);
    for (const part of ['terrace', 'bikerack', 'bush']) expect(count(winter, part)).toBe(0);
  });
});
