import { describe, expect, it } from 'vitest';
import { DEFAULT_BODY, dist, type Pose } from './rider-pose';
import { glanceAt, glanceWait, solveCarryPose, solveLeanPose, solveReachPose, solveWritePose, writingTarget } from './garage-pose';
import { solveStandPose } from './run-pose';

const arm = (p: Pose, s: 'l' | 'r') => ({
  upper: dist(p.joints[`shoulder_${s}`], p.joints[`elbow_${s}`]),
  fore: dist(p.joints[`elbow_${s}`], p.joints[`wrist_${s}`]),
  hand: dist(p.joints[`wrist_${s}`], p.joints[`knuckle_${s}`]),
});

describe('poses du garage', () => {
  const poses = { reach: solveReachPose(), carry: solveCarryPose(), write: solveWritePose(0.3) };

  it('les bras gardent leur longueur', () => {
    for (const p of Object.values(poses)) {
      for (const s of ['l', 'r'] as const) {
        const a = arm(p, s);
        expect(a.upper).toBeCloseTo(DEFAULT_BODY.upperArm, 5);
        expect(a.fore).toBeCloseTo(DEFAULT_BODY.forearm, 5);
        expect(a.hand).toBeCloseTo(DEFAULT_BODY.hand, 5);
      }
    }
  });

  it('les jambes et le buste restent ceux de la pose debout', () => {
    const stand = solveStandPose();
    for (const p of Object.values(poses)) {
      for (const j of ['root', 'thorax', 'knee_l', 'ankle_r', 'shoulder_l'] as const) expect(p.joints[j]).toEqual(stand.joints[j]);
    }
  });

  it('pour saisir le carton, les mains vont devant lui', () => {
    for (const s of ['l', 'r'] as const) expect(poses.reach.joints[`wrist_${s}`].z).toBeGreaterThan(0.3);
  });

  it('en portant, les mains sont devant le ventre, plus bas qu’en tendant les bras', () => {
    for (const s of ['l', 'r'] as const) {
      expect(poses.carry.joints[`wrist_${s}`].z).toBeGreaterThan(0.1);
      expect(poses.carry.joints[`wrist_${s}`].y).toBeLessThan(poses.reach.joints[`wrist_${s}`].y);
    }
  });

  it('en écrivant, le poignet droit atteint le tableau et la main gauche reste en bas', () => {
    const p = solveWritePose(0.3);
    expect(dist(p.joints.wrist_r, writingTarget(0.3))).toBeLessThan(0.01);
    expect(p.joints.wrist_l.y).toBeLessThan(1);
  });

  it('adossé : bras croisés devant la poitrine, la cheville droite croisée devant la gauche, pointe au sol', () => {
    const p = solveLeanPose();
    for (const s of ['l', 'r'] as const) {
      const a = arm(p, s);
      expect(a.upper).toBeCloseTo(DEFAULT_BODY.upperArm, 5);
      expect(a.fore).toBeCloseTo(DEFAULT_BODY.forearm, 5);
    }
    expect(p.joints.wrist_l.x).toBeLessThan(0); // la main gauche passe à droite
    expect(p.joints.wrist_r.x).toBeGreaterThan(0);
    expect(dist(p.joints.hip_r, p.joints.knee_r)).toBeCloseTo(DEFAULT_BODY.thigh, 5);
    expect(dist(p.joints.knee_r, p.joints.ankle_r)).toBeCloseTo(DEFAULT_BODY.shin, 5);
    expect(p.joints.ankle_r.x).toBeGreaterThan(p.joints.ankle_l.x); // croisée
    expect(p.joints.ankle_r.z).toBeGreaterThan(p.joints.ankle_l.z); // devant
    expect(Math.abs(p.joints.ball_r.y)).toBeLessThan(0.03); // la pointe touche le sol
  });

  it('adossé, il regarde devant lui, puis à gauche, puis à droite, et recommence', () => {
    expect(glanceAt(1)).toEqual({ yaw: 0, moving: false });
    expect(glanceAt(4.5).yaw).toBeCloseTo(0.6);
    expect(glanceAt(4.5).moving).toBe(false);
    expect(glanceAt(5.6).moving).toBe(true);
    expect(glanceAt(7).yaw).toBeCloseTo(-0.55);
    expect(glanceAt(9).yaw).toBe(0);
    expect(glanceAt(10.5 + 4.5).yaw).toBeCloseTo(0.6);
  });

  it('au repos, il sait quand il tournera la tête', () => {
    expect(glanceWait(1)).toBeCloseTo(2);
    expect(glanceWait(3.2)).toBe(0);
    expect(glanceWait(4)).toBeCloseTo(1.2);
    expect(glanceWait(9)).toBeCloseTo(10.5 - 9 + 3);
  });
});
