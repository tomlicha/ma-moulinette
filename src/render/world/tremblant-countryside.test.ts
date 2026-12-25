import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { TREMBLANT_MAILBOXES } from '../../domain/course/courses/tremblant-roadside-data';
import { drain } from '../../shared/util/background';
import { tremblantCountryside } from './tremblant-countryside';
import { TremblantGround } from './tremblant-spots';
import { WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const roads = [...layout.network.edges.values()].filter((e) => e.id.startsWith('tremblant') && e.id !== 'tremblant-liaison');

function nearRoad(x: number, z: number) {
  let best = { d: Infinity, character: '' };
  for (const e of roads) {
    // La maille large puis fine : le réseau de Tremblant fait 46 km.
    let near = { d: Infinity, s: 0 };
    for (let s = 0; s <= e.lengthM; s += 20) {
      const d = Math.hypot(e.pointAt(s).x - x, e.pointAt(s).z - z);
      if (d < near.d) near = { d, s };
    }
    if (near.d > 40) continue;
    for (let s = near.s - 20; s <= near.s + 20; s += 0.5) {
      const d = Math.hypot(e.pointAt(s).x - x, e.pointAt(s).z - z);
      if (d < best.d) best = { d, character: layout.network.characterAt(e.id, s) ?? '' };
    }
  }
  return best;
}

const ground = new TremblantGround(layout);
drain(tremblantCountryside(ground, layout));
const of = (part: string) => ground.spots.filter((p) => p.part === part);

describe('le bord des routes de campagne de Tremblant', () => {
  it('garde une boîte aux lettres à chaque entrée relevée, et en pose devant les maisons', () => {
    expect(of('ruralbox').length).toBeGreaterThan(TREMBLANT_MAILBOXES.length + 15);
    expect(new Set(of('ruralbox').map((p) => p.color)).size).toBeGreaterThan(2);
  });

  it('laisse les boîtes relevées à leur vraie place', () => {
    const boxes = of('ruralbox');
    for (const m of TREMBLANT_MAILBOXES) {
      const e = layout.network.edges.get(`tremblant-${m.road === 'route117' ? '117' : m.road}`)!;
      const p = e.pointAt(Math.min(Math.max(m.s, 5), e.lengthM - 5));
      expect(boxes.some((b) => Math.abs(Math.hypot(b.x - p.x, b.z - p.z) - 5.9) < 0.5)).toBe(true);
    }
  });

  it('empile du bois devant des maisons, hors de la voie rapide et derrière le parapet', () => {
    const piles = of('woodpile');
    expect(piles.length).toBeGreaterThanOrEqual(20);
    for (const p of piles) {
      const road = nearRoad(p.x, p.z);
      expect(road.d).toBeGreaterThan(6);
      expect(['highway', 'ramp', 'town']).not.toContain(road.character);
    }
  });

  it('met des canots au bord des routes que longe un lac', () => {
    const canoes = of('canoes');
    expect(canoes.length).toBeGreaterThanOrEqual(3);
    for (const p of canoes) expect(layout.waterAt(p.x, p.z).sd).toBeLessThan(70);
    canoes.forEach((a, i) => canoes.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(100)));
  });
});
