/**
 * La main : paume fine posée sur la cocotte (tube du corps fondu avec l'avant-bras), quatre doigts séparés en trois phalanges qui passent par-dessus et retombent
 * devant (index et majeur allongés vers le levier, annulaire et auriculaire plus enroulés), pouce le long de l'intérieur.
 *
 * Le gant n'est qu'une zone de couleur (`REGION.glove`) sur la peau, coupée à mi-doigt : sans épaisseur à part, la même
 * main sert gantée ou nue (le vestiaire repeint alors la zone de la couleur de la peau). Le coureur à pied (`bare`) n'a que
 * de la peau.
 */
import { Vector3 } from 'three';
import { REGION } from '../../src/render/core/asset-contract.ts';
import type { Pose } from '../../src/render/riders/rider-pose.ts';
import { MeshBuilder, oval, polyline, roundEnds, type Skin } from './mesh.ts';
import { ovalRadius, type TubeSpec } from './sdf.ts';

const vec = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y, p.z);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Sur la cocotte, la ligne des jointures du maillage est relevée d'autant au-dessus du point d'appui du squelette. */
const ON_HOOD_LIFT = 0.026;
/** Part de la première phalange couverte par le gant. */
const GLOVE_CUT = 0.55;

interface Finger {
  /** Décalage sur la ligne des jointures, de l'intérieur (côté pouce) vers l'extérieur. */
  at: number;
  len: [number, number, number];
  r: number;
  /** Angle de chaque phalange sous l'axe de la main, cumulé, en radians. */
  bend: [number, number, number];
}

const FINGERS: Finger[] = [
  { at: -0.025, len: [0.042, 0.025, 0.02], r: 0.0085, bend: [0.35, 0.95, 1.4] }, // index
  { at: -0.0082, len: [0.046, 0.028, 0.021], r: 0.0088, bend: [0.4, 1.0, 1.45] }, // majeur
  { at: 0.0088, len: [0.043, 0.027, 0.02], r: 0.0083, bend: [0.55, 1.3, 1.9] }, // annulaire
  { at: 0.0245, len: [0.034, 0.021, 0.018], r: 0.0074, bend: [0.6, 1.4, 2.0] }, // auriculaire
];

export interface HandOptions {
  /** Coureur à pied : pas de zone de gant. */
  bare: boolean;
  /** Posée sur la cocotte (cycliste assis) : la paume repose dessus. */
  onHood: boolean;
}

/** Repère de la main : poignet, jointures (relevées sur la cocotte), axe, dos et travers (du pouce vers l'auriculaire). */
export function handFrame(pose: Pose, s: 'l' | 'r', mirror: 1 | -1, onHood: boolean) {
  const wr = vec(pose.joints[`wrist_${s}`]);
  const kn = vec(pose.joints[`knuckle_${s}`]).add(new Vector3(0, onHood ? ON_HOOD_LIFT : 0, 0));
  const d = kn.clone().sub(wr).normalize();
  const out = new Vector3(mirror, 0, 0);
  // Dos de la main : vers le haut et un peu vers l'extérieur.
  const up = new Vector3(0, 1, 0).addScaledVector(out, 0.25);
  const back = up.addScaledVector(d, -up.dot(d)).normalize();
  const lat = back.clone().cross(d).normalize();
  if (lat.dot(out) < 0) lat.negate();
  return { wr, kn, d, back, lat };
}

/**
 * La paume et le dos de la main, comme un tube du corps en surface implicite : fondue avec l'avant-bras, elle le prolonge
 * sans couture au poignet. Épaisse au poignet, elle s'affine et s'élargit vers les jointures ; plate dessous, dos bombé.
 */
export function palmSpec(pose: Pose, s: 'l' | 'r', mirror: 1 | -1, bone: (name: string) => number, opts: HandOptions): TubeSpec {
  const { wr, kn, d, back } = handFrame(pose, s, mirror, opts.onHood);
  const start = wr.clone().addScaledVector(d, -0.012);
  const end = kn.clone().addScaledVector(d, 0.006);
  const L = start.distanceTo(end);
  const skin: Skin = { joints: [bone(`hand_${s}`)], weights: [1] };
  return {
    points: [start, end],
    blend: 0.01,
    front: back,
    mirror,
    radius: (ss, th) => {
      const t = Math.min(1, Math.max(0, (ss - 0.012) / (L - 0.012)));
      const w = opts.bare ? lerp(0.021, 0.041, Math.min(1, t * 1.1)) : lerp(0.03, 0.041, Math.min(1, t * 1.3));
      return ovalRadius(th, lerp(0.019, 0.012, t), lerp(0.018, 0.0145, t), w, w, opts.bare ? 2.0 : 2.4) * roundEnds(ss, 0, L, 0, 0.011);
    },
    region: () => (opts.bare ? REGION.skin : REGION.glove),
    skin: () => skin,
  };
}

/**
 * Ajoute les doigts et le pouce de la main `s` à `b`, liés à l'os `hand_<s>` (la paume est un tube du corps : `palmSpec`).
 * Rend le bout de chaque doigt (de l'index à l'auriculaire) et le milieu de la ligne des jointures, pour les vérifications.
 */
export function addHand(b: MeshBuilder, pose: Pose, s: 'l' | 'r', mirror: 1 | -1, bone: (name: string) => number, opts: HandOptions): { tips: Vector3[]; knuckles: Vector3 } {
  const glove = opts.bare ? REGION.skin : REGION.glove;
  const skin: Skin = { joints: [bone(`hand_${s}`)], weights: [1] };
  const { wr, kn, d, back, lat } = handFrame(pose, s, mirror, opts.onHood);

  const dir = (a: number) => d.clone().multiplyScalar(Math.cos(a)).addScaledVector(back, -Math.sin(a));
  const tips: Vector3[] = [];
  for (const f of FINGERS) {
    const base = kn.clone().addScaledVector(lat, f.at).addScaledVector(back, -0.002);
    const start = base.clone().addScaledVector(d, -0.012); // enfoui dans la paume
    const j1 = base.clone().addScaledVector(dir(f.bend[0]), f.len[0]);
    const j2 = j1.clone().addScaledVector(dir(f.bend[1]), f.len[1]);
    const tip = j2.clone().addScaledVector(dir(f.bend[2]), f.len[2]);
    tips.push(tip);
    const path = polyline([start, base, j1, j2, tip], 0.006);
    const L = path.length;
    const cut = 0.012 + GLOVE_CUT * f.len[0];
    b.sweep({
      path,
      ds: 0.007,
      radial: 8,
      front: back,
      sCuts: [cut],
      section: (ss, th) => {
        const k = roundEnds(ss, 0, L, 0, f.r * 0.9);
        // Doigt un peu aplati dessous, effilé vers le bout, jointures marquées.
        const taper = lerp(1, 0.82, ss / L);
        const r = f.r * taper * k;
        return oval(th, r, r * 0.88, r * 1.04, r * 1.04, 2.2);
      },
      region: (ss) => (ss < cut ? glove : REGION.skin),
      skin: () => skin,
      capStart: 'flat',
      capEnd: 'pole',
    });
  }

  // Pouce : le long de l'intérieur de la cocotte, vers l'avant et le bas.
  const tb = wr.clone().addScaledVector(d, 0.03).addScaledVector(lat, -0.03).addScaledVector(back, -0.008);
  const t1 = tb.clone().addScaledVector(d.clone().multiplyScalar(0.8).addScaledVector(back, -0.3).addScaledVector(lat, -0.1).normalize(), 0.035);
  const t2 = t1.clone().addScaledVector(d.clone().multiplyScalar(0.6).addScaledVector(back, -0.75).normalize(), 0.028);
  const thumb = polyline([tb.clone().addScaledVector(d, -0.012), tb, t1, t2], 0.008);
  b.sweep({
    path: thumb,
    ds: 0.007,
    radial: 8,
    front: back,
    sCuts: [0.032],
    section: (ss, th) => {
      const r = lerp(0.0108, 0.009, ss / thumb.length) * roundEnds(ss, 0, thumb.length, 0, 0.009);
      return oval(th, r, r, r, r);
    },
    region: (ss) => (ss < 0.032 ? glove : REGION.skin),
    skin: () => skin,
    capStart: 'flat',
    capEnd: 'pole',
  });

  return { tips, knuckles: kn };
}
