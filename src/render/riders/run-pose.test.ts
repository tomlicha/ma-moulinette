import { describe, expect, it } from 'vitest';
import { DEFAULT_BODY, dist } from './rider-pose';
import { boneLength, footAt, HEEL_BACK, RUN_SHAPE, solveStandPose, solveStridePose, strideLength, WALK_SHAPE } from './run-pose';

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
        const point = (along: number) => ({ z: p * S + f.z + fwd.z * along - up.z * B.ankleHeight, y: f.y + fwd.y * along - up.y * B.ankleHeight });
        return { heel: point(-HEEL_BACK), ball: point(B.foot) };
      };
      // Le talon se pose à la phase 0 ; l'avant-pied touche à son tour quand le pied est à plat.
      const first = { heel: at(0).heel, ball: at(g.stance * 0.4).ball };
      for (let k = 0; k <= 100; k++) {
        const a = at((g.stance * k) / 100.001);
        // Le point qui touche le sol (le talon à la pose, l'avant-pied au décollage) reste où il s'est posé.
        const onGround = [['heel', a.heel], ['ball', a.ball]] as const;
        expect(onGround.some(([n, q]) => Math.abs(q.y) < 1e-6 && Math.abs(q.z - first[n].z) < 1e-6)).toBe(true);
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
    const flight = (RUN_SHAPE.stance + 0.5) / 2;
    const run = solveStridePose(flight, RUN_SHAPE);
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
    expect(solveStridePose(RUN_SHAPE.stance / 2, RUN_SHAPE).joints.root.y).toBeLessThan(solveStridePose(RUN_SHAPE.stance + 0.05, RUN_SHAPE).joints.root.y);
  });

  it('en marchant, le poids passe au-dessus du pied d’appui', () => {
    expect(solveStridePose(WALK_SHAPE.stance / 2, WALK_SHAPE).joints.root.x).toBeGreaterThan(0.01);
    expect(solveStridePose(WALK_SHAPE.stance / 2 + 0.5, WALK_SHAPE).joints.root.x).toBeLessThan(-0.01);
  });

  it('une foulée a la longueur de celle d’un adulte', () => {
    expect(strideLength(WALK_SHAPE)).toBeGreaterThan(1.05);
    expect(strideLength(WALK_SHAPE)).toBeLessThan(1.3);
    expect(strideLength(RUN_SHAPE)).toBeGreaterThan(1.8);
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
