import { beforeAll, describe, expect, it } from 'vitest';
import { BIND_CRANK, solvePose, solveTorsoAngle } from '../../src/render/riders/rider-pose.ts';
import { neckTube, torsoTube } from './avatar.ts';
import { BIKE_FIT } from './bike.ts';
import { FIGURE } from './figure.ts';
import { cap, EAR_C, helmet, ponytailLine, skinSdf } from './head.ts';

const pose = solvePose(BIKE_FIT, BIND_CRANK, solveTorsoAngle(BIKE_FIT));
const M = FIGURE.m;
const F = FIGURE.f;
const SIDE = Math.PI / 2;

describe('torse de la cycliste', () => {
  const m = torsoTube(pose, M.torso);
  const f = torsoTube(pose, F.torso);

  it('a les épaules plus étroites', () => {
    expect(f.radius(0.5, SIDE)).toBeLessThan(m.radius(0.5, SIDE) * 0.92);
  });

  it('a la taille marquée', () => {
    expect(f.radius(0.27, SIDE)).toBeLessThan(m.radius(0.27, SIDE));
    expect(f.radius(0.27, SIDE)).toBeLessThan(f.radius(0.5, SIDE) * 0.88);
  });

  it('a une poitrine', () => {
    expect(f.radius(0.455, 0.42)).toBeGreaterThan(m.radius(0.455, 0.42) + 0.008);
  });

  it('garde le bassin', () => {
    for (const s of [0, 0.05, 0.1]) for (const th of [0, SIDE, Math.PI]) expect(f.radius(s, th)).toBe(m.radius(s, th));
  });

  it('a le cou plus fin, sans pomme d’Adam', () => {
    const nm = neckTube(pose, false, M.torso);
    const nf = neckTube(pose, false, F.torso);
    for (const s of [0.06, 0.09, 0.12]) {
      expect(nf.radius(s, SIDE)).toBeLessThan(nm.radius(s, SIDE));
      expect(nf.radius(s, 0)).toBeLessThan(nm.radius(s, 0));
    }
  });
});

/** Demi-largeur de la peau sur la ligne (y, z), cherchée de l'extérieur vers l'axe. */
function halfWidth(y: number, z: number, face = M.face) {
  for (let x = 0.1; x > 0; x -= 0.0002) if (skinSdf(x, y, z, face) < 0) return x;
  return 0;
}

/** Avancée de la peau sur la droite (x, y), cherchée de l'avant vers l'arrière. */
function depth(x: number, y: number, face = M.face) {
  for (let z = 0.16; z > 0; z -= 0.0002) if (skinSdf(x, y, z, face) < 0) return z;
  return 0;
}

describe('visage de la cycliste', () => {
  // Les deux visages en cage, leur nez et leurs lèvres se construisent à la première lecture (une minute environ) :
  // avant les mesures.
  beforeAll(() => {
    for (const face of [F.face, M.face]) for (const p of [[0, 0, 0], [0, -0.027, 0.11], [0, -0.06, 0.09]] as const) skinSdf(...p, face);
  }, 600_000);

  it('a la mâchoire plus étroite', () => {
    expect(halfWidth(-0.07, 0.0, F.face)).toBeLessThan(halfWidth(-0.07, 0.0) - 0.003);
  });

  it('a le menton plus fin', () => {
    expect(halfWidth(-0.095, 0.06, F.face)).toBeLessThan(halfWidth(-0.095, 0.06));
  });

  it('a les arcades moins saillantes', () => {
    expect(depth(0.03, 0.026, F.face)).toBeLessThan(depth(0.03, 0.026));
  });

  it('a le nez moins long', () => {
    expect(depth(0, -0.027, F.face)).toBeLessThan(depth(0, -0.027) - 0.002);
  });

  it('garde la même oreille', () => {
    // Le pavillon, au bord arrière : seule sa fusion au crâne (cheveux, visage) bouge, de moins d'un dixième de millimètre.
    const rim = [EAR_C[0] + 0.01, EAR_C[1], EAR_C[2] - 0.02] as const;
    expect(skinSdf(...rim, F.face)).toBeCloseTo(skinSdf(...rim), 6);
    const near = [EAR_C[0] + 0.006, EAR_C[1] + 0.01, EAR_C[2] - 0.004] as const;
    expect(Math.abs(skinSdf(...near, F.face) - skinSdf(...near))).toBeLessThan(0.0001);
  });
});

describe('queue de cheval', () => {
  const down: [number, number, number] = [0, -1, 0];

  it('le cycliste n’en a pas', () => {
    expect(ponytailLine(M.face, down)).toEqual([]);
  });

  it('naît sous le bord du casque et de la casquette, et en sort', () => {
    const line = ponytailLine(F.face, down);
    expect(line.length).toBeGreaterThan(3);
    const [x0, y0, z0] = line[0]!;
    expect(y0).toBeLessThan(-0.03); // sous l'occiput
    expect(z0).toBeLessThan(-0.07); // derrière la tête
    expect(Math.abs(x0)).toBeLessThan(1e-9);
    for (const p of line.slice(1)) {
      expect(helmet(...p)).toBeGreaterThan(0);
      expect(cap(...p)).toBeGreaterThan(0);
    }
  });

  it('pend avec la pesanteur, sur 15 cm au moins', () => {
    const line = ponytailLine(F.face, down);
    const last = line[line.length - 1]!;
    expect(line[0]![1] - last[1]).toBeGreaterThan(0.1);
    let len = 0;
    for (let i = 1; i < line.length; i++) len += Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1], line[i]![2] - line[i - 1]![2]);
    expect(len).toBeGreaterThan(0.15);
  });
});
