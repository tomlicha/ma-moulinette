/**
 * Les fesses de l'avatar, assis et debout : un galbe discret et d'un seul tenant (personnage neutre), sans creux ni
 * pointe, et l'arrière de la selle visible sous le cycliste. Mesuré sur la surface implicite du corps (`bodyImplicit`).
 */
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { BIND_CRANK, solvePose, solveTorsoAngle, type Pose } from '../../src/render/riders/rider-pose.ts';
import { solveBindPose } from '../../src/render/riders/run-pose.ts';
import { bodyImplicit } from './avatar.ts';
import { BIKE_FIT } from './bike.ts';
import { FIGURE } from './figure.ts';

const POSES: [string, Pose, boolean][] = [
  ['assis sur le vélo', solvePose(BIKE_FIT, BIND_CRANK, solveTorsoAngle(BIKE_FIT)), true],
  ['debout', solveBindPose(), false],
];

describe.each(POSES)('fesses %s', (_, pose, seated) => {
  const root = new Vector3(pose.joints.root.x, pose.joints.root.y, pose.joints.root.z);
  let sdf: (x: number, y: number, z: number) => number;
  beforeAll(() => {
    const { implicit } = bodyImplicit(pose, seated, { glove: true, grip: 'relaxed' }, FIGURE.m.torso);
    sdf = (x, y, z) => implicit.sdf(x, y, z);
  }, 600_000);

  /** Distance derrière le bassin de la surface arrière, à `x` de l'axe et `dy` de la hauteur du bassin. */
  const back = (x: number, dy: number) => {
    let out = -0.25;
    while (out < 0.05 && sdf(x, root.y + dy, root.z + out) > 0) out += 0.001;
    let inside = out;
    out -= 0.001;
    for (let i = 0; i < 12; i++) {
      const m = (out + inside) / 2;
      if (sdf(x, root.y + dy, root.z + m) > 0) out = m;
      else inside = m;
    }
    return -inside;
  };

  it('restent discrètes et sans séparation marquée', () => {
    for (let dy = -0.02; dy >= -0.08; dy -= 0.02) {
      const widest = Math.max(...[0.02, 0.03, 0.04, 0.05, 0.06, 0.07].map((x) => back(x, dy)));
      expect(widest).toBeLessThan(0.105); // peu saillantes
      expect(widest - back(0, dy)).toBeLessThan(0.012); // à peine un sillon
    }
  });

  it('n’ont ni creux en étoile à la naissance des cuisses', () => {
    const h = 0.004;
    for (let x = 0.066; x <= 0.11; x += 0.004)
      for (let y = 0.02; y <= 0.08; y += 0.004) {
        const lap = back(x + h, y) + back(x - h, y) + back(x, y + h) + back(x, y - h) - 4 * back(x, y);
        // Sur une bosse, les voisins sont en retrait (négatif) ; dans un creux pincé, ils dépassent le centre (1,4 mm avant).
        expect(lap).toBeLessThan(0.0006);
      }
  }, 120_000);

  it.runIf(seated)('laissent voir l’arrière de la selle', () => {
    // Au bout arrière de la selle, le corps s'arrête moins bas que son épaisseur (12 mm) : son bord dépasse dessous.
    const z = root.z - 0.08;
    let y = BIKE_FIT.saddle.y - 0.05;
    while (sdf(0.05, y, z) > 0 && y < root.y) y += 0.001;
    expect(BIKE_FIT.saddle.y - y).toBeLessThan(0.012);
  });
});
