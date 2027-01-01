import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { barLine, CLAMP, cockpit, PIVOT } from './classic-cockpit.ts';
import { MeshBuilder } from './mesh.ts';

const built = new MeshBuilder();
const REAR_BRAKE = new Vector3(0, 0.62, -0.31);
cockpit(built, { fork: new Vector3(0, 0.66, 0.46), rear: REAR_BRAKE, along: 0.82, topFront: 0.35 });

/** Les sommets d'une matière du côté gauche (x positif), à plus de `from` m de l'axe du vélo. */
function side(region: number, from: number): Vector3[] {
  const out: Vector3[] = [];
  for (let i = 0; i < built.positions.length / 3; i++) {
    const v = new Vector3(built.positions[i * 3], built.positions[i * 3 + 1], built.positions[i * 3 + 2]);
    if (built.regions[i] === region && v.x > from) out.push(v);
  }
  return out;
}
const low = (points: Vector3[], key: 'y' | 'z') => points.reduce((a, p) => (p[key] < a[key] ? p : a));
const high = (points: Vector3[], key: 'y' | 'z') => points.reduce((a, p) => (p[key] > a[key] ? p : a));

/* Les cotes viennent de photos de profil de vélos des années 80 (cintre rond, leviers Campagnolo à gaines apparentes). */

describe('La Classique : le cintre vu de côté', () => {
  const line = barLine();
  const drop = line.filter((p) => p.x > 0.19);

  it('avance de 11 à 13,5 cm devant la potence et descend de 15 à 18 cm', () => {
    expect(high(drop, 'z').z - CLAMP.z).toBeGreaterThanOrEqual(0.11);
    expect(high(drop, 'z').z - CLAMP.z).toBeLessThanOrEqual(0.135);
    expect(CLAMP.y - low(drop, 'y').y).toBeGreaterThanOrEqual(0.15);
    expect(CLAMP.y - low(drop, 'y').y).toBeLessThanOrEqual(0.18);
  });

  it('finit par des poignées qui descendent vers l’arrière', () => {
    const end = low(drop, 'z');
    const before = drop.find((p) => p.y < CLAMP.y - 0.1 && p.z < end.z + 0.08 && p.z > end.z + 0.04)!;
    expect(before.y - end.y).toBeGreaterThan(0.005);
  });

  it('un seul jet : aucun coude de plus de 16° entre deux segments', () => {
    const dirs = line.slice(1).map((p, i) => p.clone().sub(line[i]!)).filter((d) => d.length() > 1e-6);
    expect(Math.max(...dirs.slice(1).map((d, i) => (d.angleTo(dirs[i]!) * 180) / Math.PI))).toBeLessThanOrEqual(16);
  });

  it('un plongeur qui dépasse franchement du jeu de direction', () => {
    expect(CLAMP.y - 0.82).toBeGreaterThanOrEqual(0.04);
  });
});

describe('La Classique : cocottes et leviers', () => {
  const hood = side(REGION.gum, 0.15);
  const lever = side(REGION.chrome, 0.17).filter((p) => p.z > PIVOT.z - 0.02 && p.y < PIVOT.y - 0.03 && p.y > 0.7);

  it('la cocotte monte du cintre vers une corne, devant et au-dessus', () => {
    const horn = high(hood, 'y');
    const rear = low(hood, 'z');
    expect(horn.y - rear.y).toBeGreaterThanOrEqual(0.03);
    expect(horn.z - rear.z).toBeGreaterThanOrEqual(0.035);
  });

  it('son dessus reste sous la paume du cycliste', () => {
    const palm = high(hood.filter((p) => p.z > 0.6 && p.z < 0.63), 'y');
    expect(palm.y).toBeGreaterThanOrEqual(0.86);
    expect(palm.y).toBeLessThanOrEqual(0.882);
  });

  it('le levier, long, descend vers l’avant à bonne distance du cintre', () => {
    const tip = low(lever, 'y');
    expect(PIVOT.y - tip.y).toBeGreaterThanOrEqual(0.1);
    expect(tip.z - PIVOT.z).toBeGreaterThanOrEqual(0.015);
    const bar = barLine();
    const gap = Math.min(...lever.filter((p) => p.y < 0.79).map((p) => Math.min(...bar.map((q) => p.distanceTo(q)))));
    expect(gap).toBeGreaterThanOrEqual(0.045);
  });

  it('un levier percé', () => {
    expect(side(REGION.rubber, 0.17).filter((p) => p.y < PIVOT.y - 0.02 && p.y > PIVOT.y - 0.1 && p.z > PIVOT.z - 0.02).length).toBeGreaterThan(50);
  });

  it('la gaine arrière entre dans l’étrier : aucune ne s’arrête dans le vide', () => {
    const ends = [...side(REGION.chrome, -1), ...side(REGION.rubber, -1)];
    expect(Math.min(...ends.map((p) => p.distanceTo(REAR_BRAKE)))).toBeLessThanOrEqual(0.016);
  });

  it('les gaines font de grandes boucles, de 6 à 13 cm au-dessus des cornes', () => {
    const rise = high(side(REGION.rubber, 0), 'y').y - high(hood, 'y').y;
    expect(rise).toBeGreaterThanOrEqual(0.06);
    expect(rise).toBeLessThanOrEqual(0.13);
  });
});
