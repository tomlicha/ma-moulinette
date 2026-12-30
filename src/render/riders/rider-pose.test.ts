import { describe, expect, it } from 'vitest';
import { BIND_CRANK, SEATED, SEATED_STILL, solvePose, solveTorsoAngle, v3, type BikeFit } from './rider-pose';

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
    expect(Math.abs(top.shoulder_l.y - bottom.shoulder_l.y)).toBeGreaterThan(0.001);
    expect(top.wrist_l).toEqual(bottom.wrist_l);
  });
});

describe('le balancier du bassin sur la selle', () => {
  const [top, bottom] = [at(0), at(Math.PI)]; // pédale gauche en haut, puis en bas
  const still = (crank: number) => solvePose(FIT, crank, torso, undefined, SEATED_STILL).joints;

  it('la hanche qui pousse descend et avance', () => {
    expect(top.hip_l.y - bottom.hip_l.y).toBeGreaterThan(0.008);
    expect(top.hip_l.y - bottom.hip_l.y).toBeLessThan(0.025);
    expect(bottom.hip_l.z - top.hip_l.z).toBeGreaterThan(0.01);
    expect(bottom.hip_l.z - top.hip_l.z).toBeLessThan(0.025);
    expect(top.hip_r.y).toBeLessThan(bottom.hip_r.y);
  });

  it('le bassin se déporte un peu du côté qui pousse', () => {
    expect(bottom.root.x).toBeGreaterThan(0.003);
    expect(bottom.root.x).toBeLessThan(0.008);
    expect(top.root.x).toBeLessThan(-0.003);
  });

  it('le dos reste calme : seul le bas suit un peu, le haut et la tête ne bougent pas', () => {
    const apart = (p: { x: number; y: number; z: number }, q: { x: number; y: number; z: number }) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
    for (let k = 0; k < 24; k++) {
      const crank = (k / 24) * Math.PI * 2;
      const [full, ref] = [solvePose(FIT, crank, torso), solvePose(FIT, crank, torso, undefined, SEATED_STILL)];
      expect(apart(full.joints.lumbar, ref.joints.lumbar), 'bas du dos').toBeLessThan(0.006);
      expect(apart(full.joints.thorax, ref.joints.thorax), 'milieu du dos').toBeLessThan(0.001);
      expect(apart(full.joints.neckBase, ref.joints.neckBase), 'cou').toBeLessThan(0.001);
      expect(apart(full.joints.headTop, ref.joints.headTop), 'tête').toBeLessThan(0.001);
      // Le bas du dos penche à peine avec la taille (moins de 1,5°) ; il ne suit pas la rotation du bassin (5°).
      const tilt = Math.acos(Math.min(1, full.bases.spine.x.x * ref.bases.spine.x.x + full.bases.spine.x.y * ref.bases.spine.x.y + full.bases.spine.x.z * ref.bases.spine.x.z));
      expect((tilt * 180) / Math.PI, 'bas du dos vrillé').toBeLessThan(1.5);
      expect(Math.abs(full.joints.shoulder_l.y - ref.joints.shoulder_l.y), 'épaule').toBeLessThan(0.002);
    }
  });

  it('à chaque pédale en haut, le bassin bascule un peu vers l’avant et la hanche fléchit davantage', () => {
    const pose = (crank: number, stance = SEATED) => solvePose(FIT, crank, torso, undefined, stance);
    /** Angle entre le bassin et la cuisse, en degrés : plus il est petit, plus la hanche est fléchie. */
    const hipAngle = (crank: number, side: 'l' | 'r', stance = SEATED) => {
      const { joints, bases } = pose(crank, stance);
      const [hip, knee] = [joints[`hip_${side}`], joints[`knee_${side}`]];
      const thigh = { x: knee.x - hip.x, y: knee.y - hip.y, z: knee.z - hip.z };
      const up = bases.pelvis.y;
      return (Math.acos((thigh.x * up.x + thigh.y * up.y + thigh.z * up.z) / Math.hypot(thigh.x, thigh.y, thigh.z)) * 180) / Math.PI;
    };
    const flat = { ...SEATED, pelvisTilt: 0 };
    for (const [crank, side] of [[0, 'l'], [Math.PI, 'r']] as const) {
      const more = hipAngle(crank, side, flat) - hipAngle(crank, side);
      expect(more).toBeGreaterThan(1.5);
      expect(more).toBeLessThan(5);
      // Il bascule autour de la taille : ce sont les hanches qui reculent, le dos ne bouge pas.
      expect(pose(crank).joints.root.z).toBeLessThan(pose(crank, SEATED_STILL).joints.root.z - 0.0015);
    }
  });

  it('les pieds restent sur les pédales et les mains sur les cocottes', () => {
    for (let k = 0; k < 12; k++) {
      const crank = (k / 12) * Math.PI * 2;
      const [j, ref] = [at(crank), still(crank)];
      expect(j.ball_l).toEqual(ref.ball_l);
      expect(j.ball_r).toEqual(ref.ball_r);
      expect(j.wrist_l).toEqual(ref.wrist_l);
      expect(j.wrist_r).toEqual(ref.wrist_r);
    }
  });

  it('sans balancier, le bassin ne bouge pas ; à l’angle de liaison du modèle, les deux poses sont les mêmes', () => {
    expect(still(0).root).toEqual(still(Math.PI).root);
    expect(still(0).hip_l).toEqual(still(Math.PI).hip_l);
    for (const [name, p] of Object.entries(at(BIND_CRANK))) {
      const q = still(BIND_CRANK)[name as keyof ReturnType<typeof at>];
      for (const axis of ['x', 'y', 'z'] as const) expect(p[axis], name).toBeCloseTo(q[axis], 12);
    }
  });
});
