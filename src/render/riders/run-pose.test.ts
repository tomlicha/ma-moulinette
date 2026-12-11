import { describe, expect, it } from 'vitest';
import { DEFAULT_BODY, dist, dot, sub } from './rider-pose';
import { estimatedCadence } from '../../domain/run/stride';
import { boneLength, footAt, HEEL_BACK, TOE_AHEAD, TOE_SPRING, RUN_SPEEDS, runLevelAt, runShapeAt, shoulderShift, solveStandPose, solveStridePose, strideLength, WALK_SHAPE, type GaitShape } from './run-pose';

const B = DEFAULT_BODY;
const phases = Array.from({ length: 48 }, (_, i) => i / 48);
const J = runShapeAt(2.5);
const F = runShapeAt(5);

const DEG = Math.PI / 180;
type P = ReturnType<typeof solveStridePose>;
/** Flexion du genou gauche, en degrés (0 : jambe tendue). */
const kneeFlex = (p: P) => {
  const d = dist(p.joints.hip_l, p.joints.ankle_l);
  return 180 - (Math.acos(Math.max(-1, (B.thigh ** 2 + B.shin ** 2 - d ** 2) / (2 * B.thigh * B.shin))) * 180) / Math.PI;
};
/** Extension de la hanche gauche par rapport au buste, en degrés (positive : cuisse derrière). */
const hipExtension = (p: P, g: GaitShape) => {
  const y = p.joints.knee_l.y - p.joints.hip_l.y;
  const z = p.joints.knee_l.z - p.joints.hip_l.z;
  return -((Math.atan2(z, -y) + g.lean) * 180) / Math.PI;
};

describe('foulée : course et marche', () => {
  for (const [name, g] of [['footing', J], ['allure intermédiaire', runShapeAt(3.6)], ['allure rapide', F], ['marche', WALK_SHAPE]] as const) {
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
      for (const ph of phases.filter((p) => p > g.stance * 0.17 && p < g.stance * 0.5)) {
        const pose = solveStridePose(ph, g);
        expect(Math.abs(pose.joints.ball_l.y)).toBeLessThan(0.02);
      }
      expect(footAt(0, g).z).toBeGreaterThan(footAt(g.stance * 0.9, g).z);
    });

    it(`${name} : au sol, le pied ne glisse pas quand le corps avance d’une foulée`, () => {
      const S = strideLength(g);
      /** Positions, dans le monde, du talon et de l’avant-pied à la phase `p` d’appui. */
      const at = (p: number) => {
        const f = footAt(p, g);
        const fwd = { y: -Math.sin(f.pitch), z: Math.cos(f.pitch) };
        const up = { y: Math.cos(f.pitch), z: Math.sin(f.pitch) };
        const point = (along: number, spring = 0) => ({ z: p * S + f.z + fwd.z * along - up.z * (B.ankleHeight - spring), y: f.y + fwd.y * along - up.y * (B.ankleHeight - spring) });
        return { heel: point(-HEEL_BACK), ball: point(B.foot), tip: point(TOE_AHEAD, TOE_SPRING) };
      };
      // Le talon se pose à la phase 0 ; l'avant-pied touche à son tour quand le pied est à plat.
      const first = { heel: at(0).heel, ball: at(g.stance * 0.4).ball, tip: at(g.stance * 0.999).tip };
      for (let k = 0; k <= 100; k++) {
        const a = at((g.stance * k) / 100.001);
        // Le point qui touche le sol (le talon à la pose, l'avant-pied au décollage) reste où il s'est posé.
        const onGround = [['heel', a.heel], ['ball', a.ball], ['tip', a.tip]] as const;
        // Quand le pied roule de l'avant-pied sur la pointe, le point de contact glisse de quelques millimètres.
        const rolling = footAt((g.stance * k) / 100.001, g).pitch > 10 * DEG && footAt((g.stance * k) / 100.001, g).pitch < 20 * DEG;
        const tol = rolling ? 0.01 : 1e-6;
        expect(onGround.some(([n, q]) => Math.abs(q.y) < tol && Math.abs(q.z - first[n].z) < tol)).toBe(true);
      }
    });

    it(`${name} : le pied ne saute pas et ne passe pas sous le sol`, () => {
      const N = 2000;
      let prev = footAt(0, g);
      for (let k = 1; k <= N; k++) {
        const f = footAt(k / N, g);
        expect(Math.abs(f.z - prev.z)).toBeLessThan(0.004);
        expect(Math.abs(f.y - prev.y)).toBeLessThan(0.004);
        expect(Math.abs(f.pitch - prev.pitch)).toBeLessThan(0.02);
        const sole = (along: number) => f.y - Math.sin(f.pitch) * along - Math.cos(f.pitch) * B.ankleHeight;
        expect(Math.min(sole(-HEEL_BACK), sole(B.foot))).toBeGreaterThan(-0.005);
        // La pointe de la chaussure ne s'enfonce pas non plus pendant l'appui (en l'air, le pied ne touche rien).
        if (k / N < g.stance) expect(sole(TOE_AHEAD) + TOE_SPRING * Math.cos(f.pitch)).toBeGreaterThan(-0.012);
        prev = f;
      }
    });

    it(`${name} : la hanche avance du côté de la jambe de devant, l’épaule de l’autre côté`, () => {
      const pose = solveStridePose(0, g); // pied gauche devant
      expect(pose.joints.hip_l.z).toBeGreaterThan(pose.joints.hip_r.z);
      expect(pose.joints.shoulder_l.z).toBeLessThan(pose.joints.shoulder_r.z);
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
    const flight = (J.stance + 0.5) / 2;
    const run = solveStridePose(flight, J);
    expect(run.joints.ankle_l.y).toBeGreaterThan(B.ankleHeight + 0.01);
    expect(run.joints.ankle_r.y).toBeGreaterThan(B.ankleHeight + 0.01);
    for (const ph of phases) {
      const walk = solveStridePose(ph, WALK_SHAPE);
      expect(Math.min(walk.joints.ball_l.y, walk.joints.ball_r.y, walk.joints.ankle_l.y, walk.joints.ankle_r.y)).toBeLessThan(B.ankleHeight + 0.02);
    }
  });

  it('en marchant, le corps passe haut par-dessus la jambe d’appui, presque tendue ; en courant, il s’y enfonce', () => {
    const flex = (p: ReturnType<typeof solveStridePose>) => {
      const d = dist(p.joints.hip_l, p.joints.ankle_l);
      return 180 - (Math.acos((B.thigh ** 2 + B.shin ** 2 - d ** 2) / (2 * B.thigh * B.shin)) * 180) / Math.PI;
    };
    const mid = solveStridePose(WALK_SHAPE.stance / 2, WALK_SHAPE);
    expect(flex(mid)).toBeLessThan(22);
    expect(mid.joints.root.y).toBeGreaterThan(solveStridePose(0, WALK_SHAPE).joints.root.y + 0.025);
    expect(solveStridePose(J.stance / 2, J).joints.root.y).toBeLessThan(solveStridePose(J.stance + 0.05, J).joints.root.y);
  });

  it('en marchant, le poids passe au-dessus du pied d’appui', () => {
    expect(solveStridePose(WALK_SHAPE.stance / 2, WALK_SHAPE).joints.root.x).toBeGreaterThan(0.01);
    expect(solveStridePose(WALK_SHAPE.stance / 2 + 0.5, WALK_SHAPE).joints.root.x).toBeLessThan(-0.01);
  });

  it('une foulée a la longueur de celle d’un adulte', () => {
    expect(strideLength(WALK_SHAPE)).toBeGreaterThan(1.05);
    expect(strideLength(WALK_SHAPE)).toBeLessThan(1.3);
    expect(strideLength(J)).toBeGreaterThan(1.7);
    expect(strideLength(F)).toBeGreaterThan(3);
  });

  it('en courant, le talon remonte haut derrière ; en marchant, à peine', () => {
    const top = (g: GaitShape) => Math.max(...phases.map((p) => footAt(p, g).y));
    expect(top(J)).toBeGreaterThan(0.3);
    expect(top(WALK_SHAPE)).toBeLessThan(0.21);
  });
});

describe('la course suit la vitesse', () => {
  it('à l’appui, le genou plie sans que le coureur s’assoie', () => {
    for (const g of [J, F]) {
      const k = kneeFlex(solveStridePose(g.stance / 2, g));
      expect(k).toBeGreaterThan(35);
      expect(k).toBeLessThan(47);
    }
  });

  it('à la poussée, la jambe s’étend loin derrière', () => {
    // Le plus loin se lit juste après le décollage : la cuisse continue sur son élan.
    const peak = (g: GaitShape) => Math.max(...phases.map((i) => hipExtension(solveStridePose(g.stance + i * 0.12, g), g)));
    expect(peak(J)).toBeGreaterThanOrEqual(10);
    // La cheville reste plus haut qu’avec un pied qui s’enfonce par la pointe : la poussée s’étend un peu moins.
    expect(peak(F)).toBeGreaterThanOrEqual(11);
  });

  it('vite : talon près de la fesse, genou plus haut, bras plus loin derrière, buste plus penché, plus long en l’air', () => {
    const max = (g: GaitShape, f: (p: P) => number) => Math.max(...phases.map((ph) => f(solveStridePose(ph, g))));
    expect(max(F, kneeFlex)).toBeGreaterThanOrEqual(120);
    expect(max(J, kneeFlex)).toBeGreaterThanOrEqual(85);
    expect(max(J, kneeFlex)).toBeLessThan(max(F, kneeFlex));
    expect(max(F, (p) => p.joints.knee_l.y)).toBeGreaterThan(max(J, (p) => p.joints.knee_l.y) + 0.05);
    const back = (p: P) => p.joints.shoulder_l.z - p.joints.wrist_l.z;
    expect(max(F, back)).toBeGreaterThan(max(J, back));
    expect(F.lean).toBeGreaterThan(J.lean);
    expect(0.5 - F.stance).toBeGreaterThan(0.5 - J.stance);
  });

  it('la cheville reste dans ce qu’un pied sait faire : il suit le tibia quand le talon remonte', () => {
    for (const v of RUN_SPEEDS) {
      const g = runShapeAt(v);
      for (let k = 0; k < 400; k++) {
        const ph = k / 400;
        const { knee_l: knee, ankle_l: ankle } = solveStridePose(ph, g).joints;
        const shin = Math.atan2(knee.z - ankle.z, knee.y - ankle.y);
        // Angle du pied par rapport à l'équerre avec le tibia : positif pointe tendue, négatif orteils vers le tibia.
        const deg = ((footAt(ph, g).pitch - shin) * 180) / Math.PI;
        expect(deg).toBeGreaterThan(ph < g.stance ? -38 : -22);
        expect(deg).toBeLessThan(42);
      }
    }
  });

  it('la foulée s’allonge avec la vitesse et les pieds ne glissent pas', () => {
    let prev = 0;
    for (let v = 2.5; v <= 5.0001; v += 0.125) {
      const s = strideLength(runShapeAt(v));
      expect(s).toBeGreaterThan(prev);
      prev = s;
      expect(Math.abs(s / ((v * 120) / estimatedCadence(v, 'run', 1.75)) - 1)).toBeLessThanOrEqual(0.1);
    }
  });

  it('hors de la plage ou sans vitesse : l’allure la plus proche', () => {
    expect(runShapeAt(1.4)).toEqual(J);
    expect(runShapeAt(7)).toEqual(F);
    expect(runShapeAt(NaN)).toEqual(J);
    expect(runLevelAt(NaN)).toEqual({ low: 0, high: 1, t: 0 });
    expect(runLevelAt(7)).toEqual({ low: 3, high: 4, t: 1 });
    expect(runLevelAt(3.4375)).toEqual({ low: 1, high: 2, t: 0.5 });
  });

  it('d’un palier à l’autre, les chevilles ne sautent pas', () => {
    for (const ph of phases) {
      for (let i = 1; i < RUN_SPEEDS.length; i++) {
        const a = solveStridePose(ph, runShapeAt(RUN_SPEEDS[i - 1]!)).joints.ankle_l;
        const b = solveStridePose(ph, runShapeAt(RUN_SPEEDS[i]!)).joints.ankle_l;
        expect(dist(a, b)).toBeLessThan(0.2);
      }
    }
  });
});

describe('le haut du corps accompagne la course', () => {
  const fine = Array.from({ length: 96 }, (_, i) => i / 96);
  const span = (g: GaitShape, f: (p: P, ph: number) => number) => {
    const v = fine.map((ph) => f(solveStridePose(ph, g), ph));
    return Math.max(...v) - Math.min(...v);
  };
  /** Rotation de la ligne des épaules autour de la verticale, en degrés (positive : épaule gauche en arrière). */
  const turn = (p: P) => (Math.atan2(-p.bases.chest.x.z, p.bases.chest.x.x) * 180) / Math.PI;
  /** Distance d’une articulation au plan médian du buste, vers son côté, en m. */
  const aside = (p: P, joint: 'elbow' | 'wrist', s: 'l' | 'r') => (s === 'l' ? 1 : -1) * dot(sub(p.joints[`${joint}_${s}`], p.joints.thorax), p.bases.chest.x);

  it('les épaules tournent nettement, à l’opposé du bassin, davantage quand on va vite', () => {
    expect(span(J, turn)).toBeGreaterThanOrEqual(18);
    expect(span(F, turn)).toBeGreaterThanOrEqual(26);
    expect(turn(solveStridePose(0, J))).toBeGreaterThan(8); // pied gauche devant : épaule gauche en arrière
  });

  it('chaque épaule avance avec son bras et monte et descend à chaque pas', () => {
    for (const g of [J, F]) {
      expect(shoulderShift(solveStridePose(0.5, g), 'l').z).toBeGreaterThan(0.012); // bras gauche devant
      expect(shoulderShift(solveStridePose(0, g), 'l').z).toBeLessThan(-0.012);
      expect(span(g, (p) => shoulderShift(p, 'l').y)).toBeGreaterThan(0.012);
    }
  });

  it('le buste se penche un peu plus à l’appui qu’en l’air, la tête reste droite', () => {
    for (const g of [J, F]) {
      const lean = (p: P) => (p.torsoAngle * 180) / Math.PI;
      expect(span(g, lean)).toBeGreaterThanOrEqual(2.5);
      expect(lean(solveStridePose(g.stance * 0.8, g))).toBeLessThan(lean(solveStridePose(g.stance + 0.25, g)));
      expect(span(g, (p) => p.joints.headTop.z - p.joints.headBase.z)).toBeLessThan(0.01);
    }
  });

  it('les bras restent détachés du tronc, sans que les mains se croisent devant', () => {
    for (const v of RUN_SPEEDS) {
      const g = runShapeAt(v);
      for (const ph of fine) {
        const p = solveStridePose(ph, g);
        for (const s of ['l', 'r'] as const) {
          expect(aside(p, 'elbow', s)).toBeGreaterThan(0.22);
          expect(aside(p, 'wrist', s)).toBeGreaterThan(0.09);
          // À hauteur de hanche, la main passe nettement à côté du short.
          if (p.joints[`wrist_${s}`].z < 0.05) expect(aside(p, 'wrist', s)).toBeGreaterThan(0.2);
        }
      }
    }
  });

  it('en marchant et à l’arrêt, les épaules restent à leur place', () => {
    for (const p of [solveStandPose(), ...fine.map((ph) => solveStridePose(ph, WALK_SHAPE))]) {
      for (const s of ['l', 'r'] as const) expect(Math.hypot(...Object.values(shoulderShift(p, s)))).toBeLessThan(1e-9);
    }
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
  it('ne bouge pas : les modèles liés (`runner.glb`, `garage.glb`) en dépendent', async () => {
    const { solveBindPose } = await import('./run-pose');
    const p = solveBindPose();
    const round = (j: 'ankle_l' | 'ankle_r' | 'wrist_l' | 'wrist_r' | 'headTop') => [p.joints[j].x, p.joints[j].y, p.joints[j].z].map((v) => Number(v.toFixed(5)));
    expect([round('ankle_l'), round('ankle_r'), round('wrist_l'), round('wrist_r'), round('headTop')]).toMatchSnapshot();
  });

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
