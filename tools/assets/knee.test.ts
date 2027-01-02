import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { BIND_CRANK, DEFAULT_BODY, SKELETON, solvePose, solveTorsoAngle, type V3 } from '../../src/render/riders/rider-pose.ts';
import { legTube } from './avatar.ts';
import { BIKE_FIT } from './bike.ts';
import { FIGURE } from './figure.ts';
import { Tube } from './sdf.ts';

const vec = (p: V3) => new Vector3(p.x, p.y, p.z);
const pose = solvePose(BIKE_FIT, BIND_CRANK, solveTorsoAngle(BIKE_FIT, DEFAULT_BODY));
const shin = SKELETON.findIndex((b) => b.bone === 'shin_l');

describe('le genou', () => {
  const spec = legTube(pose, 'l', 1);
  const leg = new Tube(spec);
  const knee = vec(pose.joints.knee_l);
  const thighDir = knee.clone().sub(vec(pose.joints.hip_l)).normalize();
  const shinDir = vec(pose.joints.ankle_l).sub(knee).normalize();
  const along = thighDir.clone().add(shinDir).normalize();
  const fwd = thighDir.clone().sub(shinDir).normalize();
  /** Point de la peau à `a` mètres du genou le long de la jambe, cherché vers `dir`. */
  const surface = (a: number, dir: Vector3) => {
    const from = knee.clone().addScaledVector(along, a);
    let [lo, hi] = [0, 0.2];
    for (let k = 0; k < 40; k++) {
      const mid = (lo + hi) / 2;
      const p = from.clone().addScaledVector(dir, mid);
      if (leg.sdf(p.x, p.y, p.z) < 0) lo = mid;
      else hi = mid;
    }
    return from.addScaledVector(dir, lo);
  };
  const back = fwd.clone().negate();
  const steps = Array.from({ length: 61 }, (_, i) => -0.06 + i * 0.002);
  const shinWeight = (p: Vector3) => {
    const s = leg.skinAt(p);
    return s.joints.reduce((sum, j, i) => sum + (j === shin ? s.weights[i]! : 0), 0);
  };
  const normal = (p: Vector3) => {
    const h = 0.002;
    const d = (x: number, y: number, z: number) => leg.sdf(p.x + x, p.y + y, p.z + z) - leg.sdf(p.x - x, p.y - y, p.z - z);
    return new Vector3(d(h, 0, 0), d(0, h, 0), d(0, 0, h)).normalize();
  };

  it('au creux du genou, la peau passe en douceur de la cuisse au tibia (pas de saut de poids)', () => {
    const w = steps.map((a) => shinWeight(surface(a, back)));
    expect(w[0]).toBe(0);
    expect(w[w.length - 1]).toBeCloseTo(1, 5);
    for (let i = 1; i < w.length; i++) expect(Math.abs(w[i]! - w[i - 1]!), `à ${(steps[i]! * 100).toFixed(1)} cm`).toBeLessThan(0.1);
  });

  it('au creux du genou, la surface est arrondie, sans arête vive entre cuisse et mollet', () => {
    const n = steps.map((a) => normal(surface(a, back)));
    for (let i = 1; i < n.length; i++) expect((n[i]!.angleTo(n[i - 1]!) * 180) / Math.PI, `à ${(steps[i]! * 100).toFixed(1)} cm`).toBeLessThan(12);
  });

  it('le congé du creux ne gonfle pas la rotule', () => {
    const plain = new Tube({ ...spec, fillet: undefined });
    for (const a of [-0.03, 0, 0.03]) {
      const p = surface(a, fwd);
      expect(Math.abs(plain.sdf(p.x, p.y, p.z))).toBeLessThan(0.0005);
    }
  });

  it('affiné (celui de l’homme), la rotule ressort moins ; le haut de la cuisse et la cheville ne bougent pas', () => {
    const slim = new Tube(legTube(pose, 'l', 1, FIGURE.m.torso.kneeSlim));
    const front = surface(0, fwd);
    // La rotule rentre d'environ 1 cm : la peau d'avant est maintenant en dehors de la jambe.
    expect(slim.sdf(front.x, front.y, front.z)).toBeGreaterThan(0.007);
    expect(slim.sdf(front.x, front.y, front.z)).toBeLessThan(0.015);
    for (const joint of [pose.joints.hip_l, pose.joints.ankle_l]) {
      const p = vec(joint).lerp(knee, 0.15).addScaledVector(fwd, 0.03);
      expect(Math.abs(slim.sdf(p.x, p.y, p.z) - leg.sdf(p.x, p.y, p.z))).toBeLessThan(0.0005);
    }
  });
});
