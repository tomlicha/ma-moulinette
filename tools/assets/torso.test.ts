import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { BIND_CRANK, DEFAULT_BODY, solvePose, solveTorsoAngle } from '../../src/render/riders/rider-pose.ts';
import { solveBindPose } from '../../src/render/riders/run-pose.ts';
import { bodyImplicit, cageTorso, torsoTube } from './avatar.ts';
import { BIKE_FIT } from './bike.ts';
import { FIGURE } from './figure.ts';
import { Tube, type Shape } from './sdf.ts';

const M = FIGURE.m.torso;
const seated = solvePose(BIKE_FIT, BIND_CRANK, solveTorsoAngle(BIKE_FIT));
const standing = solveBindPose();

/** Volume intérieur d'une forme, compté sur une grille de 1 cm. */
function volume(shape: Shape, tube: Tube): number {
  const lo = new Vector3(Infinity, Infinity, Infinity);
  const hi = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const p of tube.spec.points) { lo.min(p); hi.max(p); }
  lo.subScalar(0.2);
  hi.addScalar(0.2);
  let n = 0;
  for (let x = lo.x; x < hi.x; x += 0.01) for (let y = lo.y; y < hi.y; y += 0.01) for (let z = lo.z; z < hi.z; z += 0.01) if (shape.sdf(x, y, z) < 0) n++;
  return n * 1e-6;
}

describe('buste de l’homme en cage', () => {
  let trunkSeated: Shape, trunkStanding: Shape, tubeSeated: Tube, tubeStanding: Tube;
  let body: ReturnType<typeof bodyImplicit>;
  beforeAll(() => {
    tubeSeated = new Tube(torsoTube(seated, M));
    tubeStanding = new Tube(torsoTube(standing, M));
    trunkSeated = cageTorso(tubeSeated, M.cage!);
    trunkStanding = cageTorso(tubeStanding, M.cage!);
    body = bodyImplicit(standing, false, { glove: false, grip: 'relaxed' }, M);
  }, 240_000);

  it('garde son volume assis comme debout', () => {
    const a = volume(trunkSeated, tubeSeated);
    const b = volume(trunkStanding, tubeStanding);
    expect(Math.abs(a - b) / b).toBeLessThan(0.05);
  }, 120_000);

  it('a les épaules à la largeur du squelette', () => {
    const nb = standing.joints.neckBase;
    const sh = standing.joints.shoulder_l;
    const dir = Math.sign(sh.x - nb.x);
    let half = 0;
    for (let y = sh.y - 0.01; y <= sh.y + 0.03; y += 0.002)
      for (let z = nb.z - 0.14; z < nb.z + 0.14; z += 0.002)
        for (let x = 0.3; x > half; x -= 0.0005) if (trunkStanding.sdf(nb.x + dir * x, y, z) < 0) { half = x; break; }
    expect(Math.abs(half - DEFAULT_BODY.shoulderHalfWidth)).toBeLessThan(0.008);
  }, 120_000);

  it('descend en pente du cou à l’épaule, sans plateau', () => {
    const nb = standing.joints.neckBase;
    const dir = Math.sign(standing.joints.shoulder_l.x - nb.x);
    // Haut de la silhouette de face, à `dx` de l'axe du cou.
    const top = (dx: number) => {
      for (let y = nb.y + 0.06; y > nb.y - 0.15; y -= 0.0005)
        for (let z = nb.z - 0.14; z < nb.z + 0.14; z += 0.004) if (body.implicit.sdf(nb.x + dir * dx, y, z) < 0) return y;
      return NaN;
    };
    const t = [0.07, 0.1, 0.13, 0.16, 0.19].map(top);
    const slope = (Math.atan2(t[0]! - t[3]!, 0.09) * 180) / Math.PI;
    expect(slope).toBeGreaterThan(20);
    expect(slope).toBeLessThan(30);
    // Chaque tronçon de 3 cm descend : pas de palier horizontal qui ferait l'épaule carrée.
    for (let i = 1; i < t.length; i++) expect(t[i - 1]! - t[i]!).toBeGreaterThan(0.003);
  }, 120_000);

  it('se raccorde sans pli au bassin, aux bras et au cou', () => {
    const J = standing.joints;
    const lines: [Vector3, Vector3][] = [
      [new Vector3(J.hip_l.x + 0.08, J.hip_l.y + 0.1, J.hip_l.z), new Vector3(J.hip_l.x + 0.08, J.hip_l.y + 0.25, J.hip_l.z)], // flanc, du bassin à la taille
      [new Vector3(J.shoulder_l.x - 0.06, J.shoulder_l.y + 0.06, J.shoulder_l.z), new Vector3(J.shoulder_l.x + 0.06, J.shoulder_l.y + 0.06, J.shoulder_l.z)], // dessus de l'épaule
      [new Vector3(J.neckBase.x + 0.1, J.neckBase.y - 0.03, J.neckBase.z), new Vector3(J.neckBase.x - 0.1, J.neckBase.y - 0.03, J.neckBase.z)], // devant le cou
    ];
    for (const [a, b] of lines) {
      const n = Math.round(a.distanceTo(b) / 0.0005);
      const d: number[] = [];
      for (let i = 0; i <= n; i++) {
        const p = a.clone().lerp(b, i / n);
        d.push(body.implicit.sdf(p.x, p.y, p.z));
      }
      // Pas de cassure : la variation d'une lecture à la suivante ne saute pas de plus de 0,3 mm.
      for (let i = 1; i < n; i++) expect(Math.abs(d[i + 1]! - 2 * d[i]! + d[i - 1]!)).toBeLessThan(0.0003);
    }
  }, 120_000);

  it('garde les zones du maillot aux mêmes hauteurs que le buste en tube', () => {
    // Même rayon partant de l'axe : la surface de la cage et celle du tube portent la même zone.
    const surface = (shape: Shape, tube: Tube, s: number, th: number) => {
      const out = new Vector3();
      for (let r = 0.01; r < 0.3; r += 0.0005) {
        tube.at(s, Math.sin(th) * r, Math.cos(th) * r, out);
        if (shape.sdf(out.x, out.y, out.z) > 0) return out;
      }
      return out;
    };
    let same = 0;
    const N = 500;
    for (let i = 0; i < N; i++) {
      const s = 0.18 + (0.45 * (i + 0.5)) / N;
      const th = ((i * 2.399963) % (2 * Math.PI)) - Math.PI;
      const a = surface(trunkStanding, tubeStanding, s, th);
      const b = surface(tubeStanding, tubeStanding, s, th);
      if (trunkStanding.regionAt(a) === tubeStanding.regionAt(b)) same++;
    }
    expect(same / N).toBeGreaterThanOrEqual(0.98);
  }, 120_000);
});
