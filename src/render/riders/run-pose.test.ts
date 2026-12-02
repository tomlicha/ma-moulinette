import { describe, expect, it } from 'vitest';
import { DEFAULT_BODY, dist } from './rider-pose';
import { boneLength, footAt, RUN_SHAPE, solveStandPose, solveStridePose, WALK_SHAPE } from './run-pose';

const B = DEFAULT_BODY;
const phases = Array.from({ length: 48 }, (_, i) => i / 48);

describe('foulée : course et marche', () => {
  for (const [name, g] of [['course', RUN_SHAPE], ['marche', WALK_SHAPE]] as const) {
    it(`${name} : les pieds restent à portée des hanches, les os ne s’étirent pas`, () => {
      for (const ph of phases) {
        const pose = solveStridePose(ph, g);
        for (const s of ['l', 'r'] as const) {
          expect(dist(pose.joints[`hip_${s}`], pose.joints[`ankle_${s}`])).toBeLessThanOrEqual(B.thigh + B.shin + 1e-6);
          expect(boneLength(pose, `hip_${s}`, `knee_${s}`)).toBeCloseTo(B.thigh, 6);
          expect(boneLength(pose, `knee_${s}`, `ankle_${s}`)).toBeCloseTo(B.shin, 6);
          expect(boneLength(pose, `ankle_${s}`, `ball_${s}`)).toBeCloseTo(Math.hypot(B.foot, B.ankleHeight), 6);
        }
        expect(boneLength(pose, 'shoulder_l', 'elbow_l')).toBeCloseTo(B.upperArm, 6);
        expect(boneLength(pose, 'elbow_r', 'wrist_r')).toBeCloseTo(B.forearm, 6);
      }
    });

    it(`${name} : le pied d’appui touche le sol, il recule sous le coureur`, () => {
      for (const ph of phases.filter((p) => p < g.stance * 0.5)) {
        const pose = solveStridePose(ph, g);
        expect(Math.abs(pose.joints.ball_l.y)).toBeLessThan(0.02);
      }
      expect(footAt(0, g).z).toBeGreaterThan(footAt(g.stance * 0.9, g).z);
    });

    it(`${name} : la jambe droite refait à la demi-foulée ce que fait la gauche`, () => {
      for (const ph of [0, 0.1, 0.3, 0.45]) {
        const a = solveStridePose(ph, g).joints.ankle_l;
        const b = solveStridePose(ph + 0.5, g).joints.ankle_r;
        expect(b.y).toBeCloseTo(a.y, 6);
        expect(b.z).toBeCloseTo(a.z, 6);
      }
    });

    it(`${name} : les bras balancent à l’opposé des jambes`, () => {
      const pose = solveStridePose(0, g); // pied gauche devant
      expect(pose.joints.ankle_l.z).toBeGreaterThan(pose.joints.ankle_r.z);
      expect(pose.joints.wrist_l.z).toBeLessThan(pose.joints.wrist_r.z);
    });
  }

  it('en courant, les deux pieds quittent le sol entre deux appuis ; en marchant, jamais', () => {
    const flight = (RUN_SHAPE.stance + 0.5) / 2;
    const run = solveStridePose(flight, RUN_SHAPE);
    expect(run.joints.ankle_l.y).toBeGreaterThan(B.ankleHeight + 0.01);
    expect(run.joints.ankle_r.y).toBeGreaterThan(B.ankleHeight + 0.01);
    for (const ph of phases) {
      const walk = solveStridePose(ph, WALK_SHAPE);
      expect(Math.min(walk.joints.ankle_l.y, walk.joints.ankle_r.y)).toBeLessThan(B.ankleHeight + WALK_SHAPE.heelRise + 1e-6);
    }
  });

  it('en courant, le talon remonte haut derrière ; en marchant, à peine', () => {
    const top = (g: typeof RUN_SHAPE) => Math.max(...phases.map((p) => footAt(p, g).y));
    expect(top(RUN_SHAPE)).toBeGreaterThan(0.3);
    expect(top(WALK_SHAPE)).toBeLessThan(0.2);
  });
});

describe('à l’arrêt', () => {
  it('debout : pieds à plat sous les hanches, bras le long du corps', () => {
    const pose = solveStandPose();
    for (const s of ['l', 'r'] as const) {
      expect(Math.abs(pose.joints[`ball_${s}`].y)).toBeLessThan(0.01);
      expect(Math.abs(pose.joints[`ankle_${s}`].z - pose.joints[`hip_${s}`].z)).toBeLessThan(0.02);
      expect(pose.joints[`wrist_${s}`].y).toBeLessThan(pose.joints[`elbow_${s}`].y);
    }
    expect(pose.joints.headTop.y).toBeGreaterThan(1.6);
  });
});

describe('pose de liaison du modèle', () => {
  it('bras écartés du tronc, os à leur longueur', async () => {
    const { solveBindPose } = await import('./run-pose');
    const pose = solveBindPose();
    for (const s of ['l', 'r'] as const) {
      const side = s === 'l' ? 1 : -1;
      // Le poignet est nettement à l'extérieur de la hanche : rien ne soude le bras au bassin.
      expect(side * (pose.joints[`wrist_${s}`].x - pose.joints[`hip_${s}`].x)).toBeGreaterThan(0.25);
      expect(boneLength(pose, `shoulder_${s}`, `elbow_${s}`)).toBeCloseTo(B.upperArm, 6);
    }
  });
});
