import { describe, expect, it } from 'vitest';
import { SEATED, solvePose, solveTorsoAngle, v3, type BikeFit } from './rider-pose';

const FIT: BikeFit = { saddle: v3(0, 0.9666, -0.266), hoodL: v3(0.205, 0.892, 0.588), hoodR: v3(-0.205, 0.892, 0.588), bb: v3(0, 0.27, 0), crankLength: 0.1765, pedalHalfWidth: 0.104 };
const torso = solveTorsoAngle(FIT);
const at = (crank: number) => solvePose(FIT, crank, torso, undefined, SEATED).joints;

describe('le cycliste assis', () => {
  it('garde les coudes rentrés : pas plus écartés que les mains', () => {
    for (let k = 0; k < 12; k++) {
      const j = at((k / 12) * Math.PI * 2);
      expect(Math.abs(j.elbow_l.x)).toBeLessThan(Math.abs(j.wrist_l.x));
      expect(Math.abs(j.elbow_r.x)).toBeLessThan(Math.abs(j.wrist_r.x));
    }
  });

  it('roule un peu des hanches et des épaules au fil du pédalage, sans quitter les cocottes', () => {
    const [top, bottom] = [at(0), at(Math.PI)];
    expect(Math.abs(top.hip_l.y - bottom.hip_l.y)).toBeGreaterThan(0.003);
    expect(Math.abs(top.hip_l.y - bottom.hip_l.y)).toBeLessThan(0.02);
    expect(Math.abs(top.shoulder_l.y - bottom.shoulder_l.y)).toBeGreaterThan(0.003);
    expect(top.wrist_l).toEqual(bottom.wrist_l);
  });
});
