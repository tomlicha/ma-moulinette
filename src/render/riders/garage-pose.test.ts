import { describe, expect, it } from 'vitest';
import { DEFAULT_BODY, dist, v3, type BikeFit, type Pose } from './rider-pose';
import { fitTargets, modelLifeAt, solveFitPose, solveTendPose, glanceAt, glanceWait, groundedCrank, groundedStep, STRADDLE_CRANK, solveHelmetPose, solveLeanPose, solvePushPose, solveStraddlePose, solveUnhookPose, solveWritePose, waitLifeAt, waitLifeWake, writingTarget } from './garage-pose';
import { solveStandPose } from './run-pose';

const arm = (p: Pose, s: 'l' | 'r') => ({
  upper: dist(p.joints[`shoulder_${s}`], p.joints[`elbow_${s}`]),
  fore: dist(p.joints[`elbow_${s}`], p.joints[`wrist_${s}`]),
  hand: dist(p.joints[`wrist_${s}`], p.joints[`knuckle_${s}`]),
});

describe('poses du garage', () => {
  const poses = { tend: solveTendPose(), write: solveWritePose(0.3) };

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

/** Les points d'appui de bike.glb (selle, cocottes, pédalier), tels que `readBikeFit` les lit. */
const FIT: BikeFit = { saddle: v3(0, 0.9666, -0.266), hoodL: v3(0.205, 0.892, 0.588), hoodR: v3(-0.205, 0.892, 0.588), bb: v3(0, 0.27, 0), crankLength: 0.1765, pedalHalfWidth: 0.104 };

const BONES = [['hip', 'knee', DEFAULT_BODY.thigh], ['knee', 'ankle', DEFAULT_BODY.shin]] as const;
const keepsBones = (p: Pose) => {
  for (const s of ['l', 'r'] as const) {
    const a = arm(p, s);
    expect(a.upper).toBeCloseTo(DEFAULT_BODY.upperArm, 5);
    expect(a.fore).toBeCloseTo(DEFAULT_BODY.forearm, 5);
    expect(a.hand).toBeCloseTo(DEFAULT_BODY.hand, 5);
    for (const [from, to, len] of BONES) expect(dist(p.joints[`${from}_${s}`], p.joints[`${to}_${s}`])).toBeCloseTo(len, 5);
  }
};
const lowest = (p: Pose, s: 'l' | 'r') => Math.min(p.joints[`ball_${s}`].y, p.joints[`ankle_${s}`].y);

describe('poses du départ', () => {
  const origin = v3(0.075, 0, 1.06);
  const poses = { unhook: solveUnhookPose(FIT, origin), push: solvePushPose(FIT, 0.32), straddle: solveStraddlePose(FIT) };

  it('les os gardent leur longueur', () => {
    for (const p of Object.values(poses)) keepsBones(p);
    keepsBones(solveHelmetPose(poses.straddle));
    keepsBones(solveHelmetPose(solveLeanPose()));
  });

  it('en décrochant, il tend les bras vers le vélo, devant lui', () => {
    for (const s of ['l', 'r'] as const) expect(poses.unhook.joints[`wrist_${s}`].z).toBeGreaterThan(0.3);
  });

  it('en poussant, la main gauche tient la cocotte gauche, à sa droite et devant lui', () => {
    const wrist = poses.push.joints.wrist_l;
    expect(wrist.x).toBeLessThan(0.1);
    expect(wrist.z).toBeGreaterThan(0.25);
    expect(wrist.y).toBeGreaterThan(0.8);
    expect(poses.push.joints.wrist_r).toEqual(solveStandPose().joints.wrist_r); // la droite reste le long du corps
  });

  it('pied à terre : le pied gauche touche le sol sur la pointe, le droit est sur la pédale, sans que rien ne traverse le sol', () => {
    const p = poses.straddle;
    expect(Math.abs(p.joints.ball_l.y)).toBeLessThan(0.01);
    expect(p.joints.ankle_l.y).toBeGreaterThan(p.joints.ball_l.y);
    expect(p.joints.ankle_l.y).toBeGreaterThan(0);
    expect(p.joints.ball_r.y).toBeGreaterThan(0.2); // sur la pédale, haut devant
    expect(p.joints.ball_r.z).toBeGreaterThan(0);
    for (const j of ['knee_l', 'knee_r', 'hip_l', 'hip_r', 'root'] as const) expect(p.joints[j].y).toBeGreaterThan(0.3);
  });

  it('pied à terre, il est assis sur la selle : bassin à la hauteur de la selle (à quelques cm), mains aux cocottes', () => {
    const p = poses.straddle;
    expect(Math.abs(p.joints.root.y - (FIT.saddle.y + DEFAULT_BODY.hipAboveSaddle))).toBeLessThan(0.08);
    expect(p.joints.root.z).toBeLessThan(0);
    for (const [s, hood] of [['l', FIT.hoodL], ['r', FIT.hoodR]] as const) expect(dist(p.joints[`wrist_${s}`], hood)).toBeLessThan(0.15);
  });

  it('ajuster le casque : la main droite monte à la tête, la gauche reste où elle est', () => {
    const base = poses.straddle;
    const p = solveHelmetPose(base);
    const head = v3((base.joints.headBase.x + base.joints.headTop.x) / 2, (base.joints.headBase.y + base.joints.headTop.y) / 2, (base.joints.headBase.z + base.joints.headTop.z) / 2);
    expect(dist(p.joints.wrist_r, head)).toBeLessThan(0.22);
    expect(p.joints.wrist_r.y).toBeGreaterThan(base.joints.wrist_r.y + 0.2);
    expect(p.joints.wrist_l).toEqual(base.joints.wrist_l);
  });

  it('debout aussi, la main va au casque, au-dessus de l’épaule', () => {
    const stand = solveLeanPose();
    const p = solveHelmetPose(stand);
    expect(p.joints.wrist_r.y).toBeGreaterThan(p.joints.shoulder_r.y);
  });

  it('les pieds restent au-dessus du sol dans toutes les poses', () => {
    for (const p of [...Object.values(poses), solveHelmetPose(poses.straddle)]) for (const s of ['l', 'r'] as const) expect(lowest(p, s)).toBeGreaterThan(-0.005);
  });
});

describe('gestes de vie en attendant', () => {
  it('rien pendant les premières secondes, puis un regard dehors, puis la main au casque, et recommence', () => {
    expect(waitLifeAt(1)).toEqual({ look: 0, helmet: 0, moving: false });
    expect(waitLifeAt(4).look).toBeCloseTo(-0.5);
    expect(waitLifeAt(4).moving).toBe(false);
    expect(waitLifeAt(3.2).moving).toBe(true);
    expect(waitLifeAt(7).look).toBe(0);
    expect(waitLifeAt(9.7).helmet).toBe(1);
    expect(waitLifeAt(12)).toEqual({ look: 0, helmet: 0, moving: false });
    expect(waitLifeAt(14 + 4).look).toBeCloseTo(-0.5);
  });

  it('jamais deux gestes à la fois, et au moins deux secondes de calme entre eux', () => {
    let calmFrom = 0;
    let longest = 0;
    for (let t = 0; t < 14; t += 0.05) {
      const g = waitLifeAt(t);
      expect(g.look !== 0 && g.helmet !== 0).toBe(false);
      if (g.moving) calmFrom = t;
      else longest = Math.max(longest, t - calmFrom);
    }
    expect(longest).toBeGreaterThanOrEqual(2);
  });

  it('sait dans combien de temps il bougera', () => {
    expect(waitLifeWake(1)).toBeCloseTo(2);
    expect(waitLifeWake(3.2)).toBe(0);
    expect(waitLifeWake(6)).toBeCloseTo(2.5);
    expect(waitLifeWake(11)).toBeCloseTo(14 - 11 + 3);
  });
});

describe('pied à terre sur la route', () => {
  it('la manivelle rejoint la pose posée par le plus court chemin', () => {
    expect(groundedCrank(1, 0)).toBe(1);
    expect(groundedCrank(1, 1)).toBeCloseTo(STRADDLE_CRANK, 9);
    expect(groundedCrank(STRADDLE_CRANK + 0.4, 0.5)).toBeCloseTo(STRADDLE_CRANK + 0.2, 9);
  });

  it('il pose et relève le pied en une demi-seconde', () => {
    expect(groundedStep(0, 1, 0.25)).toBeCloseTo(0.5, 9);
    expect(groundedStep(0.5, 1, 1)).toBe(1);
    expect(groundedStep(1, 0, 0.25)).toBeCloseTo(0.5, 9);
  });
});

describe('au vestiaire', () => {
  it('modelLifeAt reste dans ses bornes, respire, et change de jambe d’appui', () => {
    const s = Array.from({ length: 1200 }, (_, i) => modelLifeAt(i / 40));
    expect(Math.min(...s.map((x) => x.breath))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...s.map((x) => x.breath))).toBeLessThanOrEqual(1);
    expect(Math.max(...s.map((x) => x.breath))).toBeGreaterThan(0.95);
    expect(Math.max(...s.map((x) => Math.abs(x.look)))).toBeLessThanOrEqual(0.5);
    expect(Math.max(...s.map((x) => Math.abs(x.look)))).toBeGreaterThan(0.1);
    expect(new Set(s.map((x) => Math.sign(Math.round(x.shift * 10)))).size).toBe(3);
  });

  it('la respiration revient toutes les 4 s environ', () => {
    expect(modelLifeAt(0).breath).toBeCloseTo(modelLifeAt(4).breath, 5);
  });

  it.each(['torso', 'head', 'eyes', 'feet', 'hands'] as const)('%s : les mains vont à la pièce, les bras gardent leur longueur', (g) => {
    const p = solveFitPose(g);
    for (const [side, target] of fitTargets(g)) expect(dist(p.joints[`wrist_${side}`], target)).toBeLessThan(0.08);
    for (const s of ['l', 'r'] as const) {
      expect(arm(p, s).upper).toBeCloseTo(DEFAULT_BODY.upperArm, 5);
      expect(arm(p, s).fore).toBeCloseTo(DEFAULT_BODY.forearm, 5);
    }
  });

  it('penché sur le vélo ou les chaussures : les mains devant lui, plus bas que la poitrine', () => {
    const p = solveTendPose();
    for (const s of ['l', 'r'] as const) {
      expect(p.joints[`wrist_${s}`].z).toBeGreaterThan(0.25);
      expect(p.joints[`wrist_${s}`].y).toBeLessThan(1.05);
    }
  });
});
