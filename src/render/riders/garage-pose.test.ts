import { describe, expect, it } from 'vitest';
import { BIKE_AHEAD_M, BIKE_SIDE_M, mountShift } from '../../domain/garage/director';
import { add, DEFAULT_BODY, dist, dot, length, sub, v3, type BikeFit, type Pose, type V3 } from './rider-pose';
import { modelLifeAt, solveTendPose, glanceAt, glanceWait, groundedCrank, groundedStep, STRADDLE_CRANK, solveHelmetPose, solveLeanPose, solveRestPose, restAt, restWait, REST_HOLD_S, REST_MOVE_S, gripAt, solveHoldPose, leaned, mountLean, solveMountPose, solveStraddlePose, solveWritePose, waitLifeAt, waitLifeWake, writingTarget } from './garage-pose';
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

  it('adossé : main gauche sur la hanche, l’autre le long du corps, les pieds à plat et écartés, rien de croisé', () => {
    const p = solveLeanPose();
    for (const s of ['l', 'r'] as const) {
      const a = arm(p, s);
      expect(a.upper).toBeCloseTo(DEFAULT_BODY.upperArm, 5);
      expect(a.fore).toBeCloseTo(DEFAULT_BODY.forearm, 5);
    }
    // Chaque main et chaque pied reste de son côté (x positif : la gauche) : les modèles n'ont pas d'os de doigts.
    for (const j of ['wrist', 'knuckle'] as const) {
      expect(p.joints[`${j}_l`].x).toBeGreaterThan(DEFAULT_BODY.hipHalfWidth);
      expect(p.joints[`${j}_r`].x).toBeLessThan(-DEFAULT_BODY.hipHalfWidth);
    }
    expect(p.joints.wrist_l.y).toBeGreaterThan(p.joints.hip_l.y); // sur la hanche
    expect(p.joints.ankle_l.x - p.joints.ankle_r.x).toBeGreaterThan(0.2);
    expect(p.joints.ankle_r.z).toBeGreaterThan(p.joints.ankle_l.z + 0.08); // le droit avancé
    expect(dist(p.joints.hip_r, p.joints.knee_r)).toBeCloseTo(DEFAULT_BODY.thigh, 5);
    expect(dist(p.joints.knee_r, p.joints.ankle_r)).toBeCloseTo(DEFAULT_BODY.shin, 5);
    for (const s of ['l', 'r'] as const) expect(Math.abs(p.joints[`ball_${s}`].y)).toBeLessThan(0.03);
  });

  it('l’autre attitude : bras croisés, la cheville droite croisée devant la gauche, pointe au sol à côté d’elle', () => {
    const p = solveRestPose(1);
    for (const s of ['l', 'r'] as const) {
      const a = arm(p, s);
      expect(a.upper).toBeCloseTo(DEFAULT_BODY.upperArm, 5);
      expect(a.fore).toBeCloseTo(DEFAULT_BODY.forearm, 5);
    }
    expect(p.joints.wrist_l.x).toBeLessThan(0); // la main gauche passe à droite
    expect(p.joints.wrist_r.x).toBeGreaterThan(0);
    // L'avant-bras droit passe devant et au-dessus du gauche, sans le toucher.
    expect(p.joints.wrist_r.y - p.joints.wrist_l.y).toBeGreaterThan(0.06);
    expect(p.joints.wrist_r.z).toBeGreaterThan(p.joints.wrist_l.z);
    expect(p.joints.ankle_r.z).toBeGreaterThan(p.joints.ankle_l.z + 0.08); // devant
    expect(p.joints.ankle_r.x - p.joints.ankle_l.x).toBeGreaterThan(0.1); // les chaussures ne se touchent pas
    expect(Math.abs(p.joints.ball_r.y)).toBeLessThan(0.04);
  });

  it('d’une attitude à l’autre, les bras gardent leur longueur et rien ne saute', () => {
    let before = solveRestPose(0);
    for (let i = 1; i <= 30; i++) {
      const p = solveRestPose(i / 30);
      for (const s of ['l', 'r'] as const) {
        expect(arm(p, s).upper).toBeCloseTo(DEFAULT_BODY.upperArm, 5);
        expect(dist(p.joints[`wrist_${s}`], before.joints[`wrist_${s}`])).toBeLessThan(0.06);
      }
      expect(dist(p.joints.ankle_r, before.joints.ankle_r)).toBeLessThan(0.06);
      before = p;
    }
  });

  it('il tient une attitude, passe à l’autre, la tient, et revient', () => {
    expect(restAt(0)).toEqual({ k: 0, moving: false });
    expect(restWait(0)).toBe(REST_HOLD_S);
    expect(restAt(REST_HOLD_S + REST_MOVE_S / 2).k).toBeCloseTo(0.5);
    expect(restAt(REST_HOLD_S + REST_MOVE_S / 2).moving).toBe(true);
    expect(restWait(REST_HOLD_S + REST_MOVE_S / 2)).toBe(0);
    expect(restAt(REST_HOLD_S + REST_MOVE_S + 1)).toEqual({ k: 1, moving: false });
    expect(restAt(2 * (REST_HOLD_S + REST_MOVE_S) + 1)).toEqual({ k: 0, moving: false });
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
  // Le vélo à sa droite (`BIKE_SIDE_M`), lui à hauteur du guidon (`BIKE_AHEAD_M`).
  const origin = v3(-BIKE_SIDE_M, 0, -BIKE_AHEAD_M);
  const poses = { hold: solveHoldPose(FIT, origin), straddle: solveStraddlePose(FIT) };

  it('les os gardent leur longueur', () => {
    for (const p of Object.values(poses)) keepsBones(p);
    keepsBones(solveHelmetPose(poses.straddle));
    keepsBones(solveHelmetPose(solveLeanPose()));
  });

  it('en tenant le vélo, chaque main est posée sur sa cocotte, pas dans le vide', () => {
    for (const [s, hood] of [['l', FIT.hoodL], ['r', FIT.hoodR]] as const) {
      expect(dist(poses.hold.joints[`wrist_${s}`], add(origin, gripAt(hood)))).toBeLessThan(0.02);
    }
  });

  it('il se penche vers le guidon, la tête droite, sans bouger les jambes', () => {
    const stand = solveStandPose();
    expect(poses.hold.joints.neckBase.z).toBeGreaterThan(stand.joints.neckBase.z + 0.1);
    expect(poses.hold.joints.neckBase.y).toBeLessThan(stand.joints.neckBase.y);
    expect(poses.hold.bases.head).toEqual(stand.bases.head);
    for (const j of ['root', 'hip_l', 'knee_l', 'ankle_l', 'hip_r', 'knee_r', 'ankle_r'] as const) expect(poses.hold.joints[j]).toEqual(stand.joints[j]);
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

  it('ajuster le casque : le coude passe devant l’épaule, le bras ne part pas en arrière', () => {
    for (const base of [poses.straddle, solveStandPose()]) {
      const { elbow_r, shoulder_r } = solveHelmetPose(base).joints;
      expect(elbow_r.z).toBeGreaterThan(shoulder_r.z);
      expect(elbow_r.y).toBeLessThan(shoulder_r.y + 0.15);
    }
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

describe('la main du garage sur la cocotte', () => {
  const fit: BikeFit = { ...FIT, hands: 'relaxed' };

  it('à la fin de l’enjambement, elle est tournée comme en selle : pas d’à-coup au passage', () => {
    const mounted = solveMountPose(fit, 1);
    const seated = solveStraddlePose(fit);
    for (const s of ['l', 'r'] as const)
      for (const axis of ['x', 'y'] as const) expect(dist(mounted.bases[`hand_${s}`][axis], seated.bases[`hand_${s}`][axis])).toBeLessThan(0.01);
  });
});

describe('pied à terre sur un vélo à prolongateurs', () => {
  const aero = { padL: v3(0.11, 0.99, 0.5), padR: v3(-0.11, 0.99, 0.5), gripL: v3(0.05, 1.03, 0.82), gripR: v3(-0.05, 1.03, 0.82) };

  it('il tient le cintre de base, pas les prolongateurs', () => {
    const p = solveStraddlePose({ ...FIT, aero });
    for (const [s, hood] of [['l', FIT.hoodL], ['r', FIT.hoodR]] as const) expect(dist(p.joints[`wrist_${s}`], hood)).toBeLessThan(0.15);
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
  it('modelLifeAt reste dans ses bornes et change de jambe d’appui', () => {
    const s = Array.from({ length: 1200 }, (_, i) => modelLifeAt(i / 40));
    expect(Math.max(...s.map((x) => Math.abs(x.look)))).toBeLessThanOrEqual(0.5);
    expect(Math.max(...s.map((x) => Math.abs(x.look)))).toBeGreaterThan(0.1);
    expect(new Set(s.map((x) => Math.sign(Math.round(x.shift * 10)))).size).toBe(3);
  });

  it('penché sur le vélo ou les chaussures : les mains devant lui, plus bas que la poitrine', () => {
    const p = solveTendPose();
    for (const s of ['l', 'r'] as const) {
      expect(p.joints[`wrist_${s}`].z).toBeGreaterThan(0.25);
      expect(p.joints[`wrist_${s}`].y).toBeLessThan(1.05);
    }
  });
});

describe('l’enjambement', () => {
  const steps = Array.from({ length: 101 }, (_, i) => i / 100);
  /** La pose à `k`, et le passage de son repère à celui du vélo (immobile : c'est lui qui s'y déplace). */
  const at = (k: number) => {
    const { side, ahead } = mountShift(k);
    const pose = solveMountPose(FIT, k);
    const onBike = (p: V3) => v3(p.x + side, p.y, p.z + ahead);
    return { pose, onBike, origin: v3(-side, 0, -ahead) };
  };

  it('part de la tenue à côté du vélo et finit assis, pied à terre', () => {
    const hold = solveHoldPose(FIT, v3(-BIKE_SIDE_M, 0, -BIKE_AHEAD_M));
    const straddle = solveStraddlePose(FIT);
    for (const [k, want] of [[0, hold], [1, straddle]] as const) {
      const { joints } = at(k).pose;
      for (const j of Object.keys(want.joints) as (keyof Pose['joints'])[]) expect(dist(joints[j], want.joints[j]), `${k} ${j}`).toBeLessThan(0.01);
    }
  });

  it('les mains ne lâchent pas les cocottes et les os gardent leur longueur', () => {
    for (const k of steps) {
      const { pose, origin } = at(k);
      keepsBones(pose);
      for (const [s, hood] of [['l', FIT.hoodL], ['r', FIT.hoodR]] as const) expect(dist(pose.joints[`wrist_${s}`], add(origin, leaned(gripAt(hood), mountLean(k)))), `${k} ${s}`).toBeLessThan(0.02);
    }
  });

  it('la jambe droite passe par-dessus la selle, d’un côté à l’autre, sans la traverser', () => {
    let highest = 0;
    for (const k of steps) {
      const { pose, onBike } = at(k);
      const [hip, knee, ankle, ball] = (['hip_r', 'knee_r', 'ankle_r', 'ball_r'] as const).map((j) => onBike(pose.joints[j]));
      highest = Math.max(highest, ankle!.y);
      // La jambe a une épaisseur : rayon mesuré sur le maillage, de la hanche à la pointe.
      for (const [a, b, from, to] of [[hip!, knee!, 0.085, 0.06], [knee!, ankle!, 0.055, 0.04], [ankle!, ball!, 0.04, 0.04]] as const)
        for (let u = 0; u <= 1; u += 0.05) {
          const p = v3(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, a.z + (b.z - a.z) * u);
          const radius = from + (to - from) * u;
          // La selle, penchée avec le vélo : 24 cm de long, 7 cm de demi-largeur au plus. Assis (fin), les cuisses la bordent.
          const saddle = leaned(FIT.saddle, mountLean(k));
          const over = Math.abs(p.x - saddle.x) < 0.05 + radius / 2 && Math.abs(p.z - saddle.z) < 0.08 + radius / 2;
          if (over && k < 0.8) expect(p.y - radius, `k=${k}`).toBeGreaterThan(saddle.y);
        }
    }
    expect(highest).toBeGreaterThan(FIT.saddle.y + 0.08);
    // Le vélo se couche vers lui le temps de passer la jambe, et se redresse sous lui.
    expect(mountLean(0)).toBe(0);
    expect(mountLean(0.45)).toBeGreaterThan(0.15);
    expect(mountLean(1)).toBe(0);
    expect(at(0).onBike(at(0).pose.joints.ankle_r).x).toBeGreaterThan(0);
    expect(at(1).onBike(at(1).pose.joints.ankle_r).x).toBeLessThan(0);
  });

  it('en s’asseyant, il se pose sur la selle par le dessus : les fesses ne la traversent pas', () => {
    const seatedAt = at(1).pose.joints.root.y - FIT.saddle.y;
    for (const k of steps.filter((k) => k >= 0.55)) {
      const root = at(k).onBike(at(k).pose.joints.root);
      const saddle = leaned(FIT.saddle, mountLean(k));
      if (Math.abs(root.x - saddle.x) < 0.14 && root.z - saddle.z < 0.2) expect(root.y - saddle.y, `k=${k}`).toBeGreaterThan(seatedAt - 0.015 + (k < 0.85 ? 0.03 : 0));
    }
  });

  it('aucun pied ne passe sous le sol, et le gauche reste près de lui', () => {
    for (const k of steps) {
      const { joints } = at(k).pose;
      for (const s of ['l', 'r'] as const) expect(joints[`ball_${s}`].y, `${k} ${s}`).toBeGreaterThan(-0.01);
      expect(joints.ball_l.y, `${k}`).toBeLessThan(0.08);
    }
  });

  it('sans à-coup : d’un centième à l’autre, aucune articulation ne saute', () => {
    for (let i = 1; i < steps.length; i++) {
      const a = at(steps[i - 1]!);
      const b = at(steps[i]!);
      for (const j of Object.keys(a.pose.joints) as (keyof Pose['joints'])[]) expect(dist(a.onBike(a.pose.joints[j]), b.onBike(b.pose.joints[j])), `${i} ${j}`).toBeLessThan(0.08);
    }
  });

  it('aucune cheville ne se casse : le pied suit le tibia', () => {
    for (const k of steps) {
      const { joints } = at(k).pose;
      for (const s of ['l', 'r'] as const) {
        const shin = sub(joints[`ankle_${s}`], joints[`knee_${s}`]);
        const foot = sub(joints[`ball_${s}`], joints[`ankle_${s}`]);
        const degrees = (Math.acos(dot(shin, foot) / (length(shin) * length(foot))) * 180) / Math.PI;
        // Debout, à plat : 60°. En deçà de 20° la pointe est tendue à l'excès, au-delà de 100° le pied se retourne.
        expect(degrees, `${k} ${s}`).toBeGreaterThan(20);
        expect(degrees, `${k} ${s}`).toBeLessThan(100);
      }
    }
  });

  it('les genoux bougent comme des genoux : jamais verrouillés ni repliés à fond, ni jetés sur le côté', () => {
    for (const k of steps) {
      const { joints } = at(k).pose;
      for (const s of ['l', 'r'] as const) {
        const thigh = sub(joints[`knee_${s}`], joints[`hip_${s}`]);
        const shin = sub(joints[`ankle_${s}`], joints[`knee_${s}`]);
        const flex = (Math.acos(Math.min(1, dot(thigh, shin) / (length(thigh) * length(shin)))) * 180) / Math.PI;
        expect(flex, `${k} ${s}`).toBeGreaterThan(s === 'l' ? 2 : 5); // la jambe d'appui peut être presque tendue
        expect(flex, `${k} ${s}`).toBeLessThan(125);
        expect(Math.abs(joints[`knee_${s}`].x - joints[`hip_${s}`].x), `${k} ${s}`).toBeLessThan(0.32);
      }
    }
  });
});
