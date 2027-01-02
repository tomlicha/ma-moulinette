import { describe, expect, it } from 'vitest';
import { bikeLean, DEFAULT_BODY, SEATED, SEATED_STILL, solvePose, solveTorsoAngle, STANDING, STANDING_STILL, v3, type BikeFit, type V3 } from './rider-pose';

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

describe('la danseuse', () => {
  const upright = solveTorsoAngle(FIT, undefined, STANDING);
  const dance = (crank: number) => solvePose(FIT, crank, upright, undefined, STANDING).joints;
  const round = Array.from({ length: 72 }, (_, i) => (i / 72) * Math.PI * 2);
  /** Un point du repère du vélo, remis dans le monde : le vélo est couché de `bikeLean` autour de la ligne des pneus. */
  const world = (p: V3, crank: number): V3 => {
    const a = bikeLean(crank);
    return v3(p.x * Math.cos(a) - p.y * Math.sin(a), p.x * Math.sin(a) + p.y * Math.cos(a), p.z);
  };
  const apart = (p: V3, q: V3) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
  const span = (f: (crank: number) => number) => Math.max(...round.map(f)) - Math.min(...round.map(f));
  const [pushLeft, pushRight] = [Math.PI / 2, (3 * Math.PI) / 2];

  it('le vélo se couche à l’opposé de la jambe qui pousse', () => {
    // +x est la gauche du coureur : jambe gauche en poussée, le haut du vélo part à droite.
    expect(world(v3(0, 1, 0), pushLeft).x).toBeLessThan(-0.1);
    expect(world(v3(0, 1, 0), pushRight).x).toBeGreaterThan(0.1);
  });

  it('le coureur reste à peu près d’aplomb pendant que le vélo se couche sous lui', () => {
    const across = (c: number) => world(dance(c).neckBase, c).x;
    expect(span(across)).toBeLessThan(0.05);
    // La selle, elle, voyage : trois fois plus que les épaules.
    expect(span((c) => world(FIT.saddle, c).x)).toBeGreaterThan(3 * span(across));
  });

  it('le bassin quitte la selle, avance au-dessus du pédalier et passe du côté qui pousse', () => {
    for (const c of round) {
      const root = world(dance(c).root, c);
      const sat = solvePose(FIT, c, torso, undefined, SEATED_STILL).joints.root;
      expect(root.y - sat.y).toBeGreaterThan(0.03);
      expect(root.z - sat.z).toBeGreaterThan(0.12);
    }
    expect(world(dance(pushLeft).root, pushLeft).x).toBeGreaterThan(0.01);
    expect(world(dance(pushRight).root, pushRight).x).toBeLessThan(-0.01);
  });

  it('le corps tombe sur la pédale à chaque coup et remonte, deux fois par tour', () => {
    const height = (c: number) => world(dance(c).root, c).y;
    expect(span(height)).toBeGreaterThan(0.025);
    const lows = round.filter((c) => height(c) < height(c - Math.PI / 36) && height(c) <= height(c + Math.PI / 36));
    expect(lows).toHaveLength(2);
    // Au plus bas après la mi-descente, dans la poussée.
    for (const low of lows) expect((low % Math.PI) / Math.PI).toBeGreaterThan(0.5);
  });

  it('les pieds suivent les pédales et les mains les cocottes, sans jambe ni bras trop tendus', () => {
    for (const c of round) {
      const [j, ref] = [dance(c), solvePose(FIT, c, upright, undefined, STANDING_STILL).joints];
      expect(j.ball_l).toEqual(ref.ball_l);
      expect(j.wrist_r).toEqual(ref.wrist_r);
      for (const s of ['l', 'r'] as const) {
        expect(apart(j[`hip_${s}`], j[`ankle_${s}`]), 'jambe').toBeLessThan(DEFAULT_BODY.thigh + DEFAULT_BODY.shin - 0.01);
        expect(apart(j[`shoulder_${s}`], j[`wrist_${s}`]), 'bras').toBeLessThan(DEFAULT_BODY.upperArm + DEFAULT_BODY.forearm + 0.002);
      }
    }
  });

  it('le bras du côté qui pousse se plie, l’autre s’allonge', () => {
    const reach = (c: number, s: 'l' | 'r') => apart(dance(c)[`shoulder_${s}`], dance(c)[`wrist_${s}`]);
    expect(reach(pushLeft, 'r') - reach(pushLeft, 'l')).toBeGreaterThan(0.04);
    expect(reach(pushRight, 'l') - reach(pushRight, 'r')).toBeGreaterThan(0.04);
  });

  it('les cuisses ne traversent pas la selle, qui passe derrière elles', () => {
    const nose = v3(0, FIT.saddle.y, FIT.saddle.z + 0.13);
    for (const c of round) {
      const j = dance(c);
      for (const s of ['l', 'r'] as const) {
        const [a, b] = [j[`hip_${s}`], j[`knee_${s}`]];
        const ab = v3(b.x - a.x, b.y - a.y, b.z - a.z);
        const t = Math.max(0, Math.min(1, ((nose.x - a.x) * ab.x + (nose.y - a.y) * ab.y + (nose.z - a.z) * ab.z) / (ab.x ** 2 + ab.y ** 2 + ab.z ** 2)));
        // Rayon de la cuisse, de la hanche (9 cm) au genou (5,5 cm). Le bec peut la frôler, comme en vrai : 5 mm au plus.
        expect(apart(nose, v3(a.x + ab.x * t, a.y + ab.y * t, a.z + ab.z * t))).toBeGreaterThan(0.085 - 0.035 * t);
      }
    }
  });

  it('sans mouvement, le vélo est droit et le bassin au milieu', () => {
    for (const c of round) expect(solvePose(FIT, c, upright, undefined, STANDING_STILL).joints.root.x).toBeCloseTo(0, 9);
  });
});
