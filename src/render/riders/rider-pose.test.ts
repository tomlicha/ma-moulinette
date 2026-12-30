import { describe, expect, it } from 'vitest';
import { SEATED, SEATED_STILL, solvePose, solveTorsoAngle, v3, type BikeFit } from './rider-pose';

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

  const round = Array.from({ length: 72 }, (_, i) => (i / 72) * Math.PI * 2);
  const full = (crank: number) => solvePose(FIT, crank, torso);
  const ref = (crank: number) => solvePose(FIT, crank, torso, undefined, SEATED_STILL);
  /** Écart entre les extrêmes d'une grandeur sur un tour. */
  const span = (f: (crank: number) => number) => Math.max(...round.map(f)) - Math.min(...round.map(f));
  /** Angle de pédalier où la grandeur est la plus grande. */
  const peakAt = (f: (crank: number) => number) => round.reduce((best, c) => (f(c) > f(best) ? c : best), 0);
  const deg = (rad: number) => (rad * 180) / Math.PI;

  it('le bas du dos reste calme', () => {
    const apart = (p: { x: number; y: number; z: number }, q: { x: number; y: number; z: number }) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
    for (const crank of round) {
      expect(apart(full(crank).joints.lumbar, ref(crank).joints.lumbar), 'bas du dos').toBeLessThan(0.006);
      expect(apart(full(crank).joints.thorax, ref(crank).joints.thorax), 'milieu du dos').toBeLessThan(0.001);
    }
  });

  it('les épaules se balancent légèrement, une fois par tour, vers la jambe qui pousse', () => {
    const roll = (c: number) => full(c).joints.shoulder_l.y - full(c).joints.shoulder_r.y;
    expect(span(roll)).toBeGreaterThan(0.009);
    expect(span(roll)).toBeLessThan(0.018);
    expect(span((c) => full(c).joints.shoulder_l.y)).toBeLessThan(0.018);
    const side = (c: number) => full(c).joints.neckBase.x;
    expect(span(side)).toBeGreaterThan(0.004);
    expect(span(side)).toBeLessThan(0.009);
    // Pédale gauche en bas (π) : le haut du corps penche à gauche.
    expect(side(Math.PI)).toBeGreaterThan(0.002);
    expect(roll(Math.PI)).toBeLessThan(0);
  });

  it('la tête suit à peine, en restant droite : le regard ne penche pas', () => {
    const side = (c: number) => full(c).joints.headTop.x;
    expect(span(side)).toBeGreaterThan(0.007);
    expect(span(side)).toBeLessThan(0.014);
    // Le cou penche de lui-même à peine : l’essentiel vient des épaules.
    expect(span((c) => full(c).joints.headBase.x - full(c).joints.neckBase.x)).toBeLessThan(0.004);
    for (const crank of round) expect(Math.abs(deg(Math.asin(full(crank).bases.head.x.y))), 'tête penchée').toBeLessThan(0.3);
  });

  it('la tête pique un peu du nez à chaque coup de pédale, deux fois par tour', () => {
    /** Hauteur du sommet de la tête au-dessus de sa base : elle baisse quand la tête plonge. */
    const height = (c: number) => full(c).joints.headTop.y - full(c).joints.headBase.y;
    const nod = (c: number) => deg(Math.asin(full(c).bases.head.y.y));
    expect(span(nod)).toBeGreaterThan(0.6);
    expect(span(nod)).toBeLessThan(1.5);
    const lows = round.filter((c) => height(c) < height(c - Math.PI / 36) && height(c) <= height(c + Math.PI / 36));
    expect(lows).toHaveLength(2);
  });

  it('le mouvement remonte comme une vague : le bassin d’abord, les épaules ensuite, la tête en dernier', () => {
    const hip = peakAt((c) => full(c).joints.root.x);
    const shoulders = peakAt((c) => full(c).joints.neckBase.x);
    const head = peakAt((c) => full(c).joints.headTop.x - full(c).joints.neckBase.x);
    expect(deg(shoulders - hip)).toBeGreaterThan(10);
    expect(deg(shoulders - hip)).toBeLessThan(45);
    expect(deg(head - shoulders)).toBeGreaterThan(10);
    expect(deg(head - shoulders)).toBeLessThan(45);
  });

  it('les bras gardent leur longueur quand les épaules bougent', () => {
    const length = (p: { x: number; y: number; z: number }, q: { x: number; y: number; z: number }) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
    for (const crank of round) {
      for (const [a, b] of [['shoulder_l', 'elbow_l'], ['elbow_l', 'wrist_l'], ['shoulder_r', 'elbow_r'], ['elbow_r', 'wrist_r']] as const)
        expect(length(full(crank).joints[a], full(crank).joints[b])).toBeCloseTo(length(ref(crank).joints[a], ref(crank).joints[b]), 6);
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

  it('le balancier ne change pas l’inclinaison du buste, donc ni la position de repos ni le modèle', () => {
    expect(solveTorsoAngle(FIT, undefined, SEATED)).toBe(solveTorsoAngle(FIT, undefined, SEATED_STILL));
  });

  it('sans balancier, ni le bassin ni le haut du corps ne bougent', () => {
    for (const name of ['root', 'hip_l', 'shoulder_l', 'neckBase', 'headTop'] as const) expect(still(1)[name], name).toEqual(still(4)[name]);
  });
});
