/**
 * La main du coureur à pied : une main au repos, doigts un peu écartés et enroulés (le petit doigt le plus fermé), pouce
 * qui s'écarte de l'index. Proportions d'une vraie main détendue (photographie de référence), jointures en arc.
 *
 * Contrairement à la main du cycliste (des tubes balayés sur une paume du corps), la main entière est ici une seule
 * surface implicite, extraite sur une grille de 2,5 mm : paume, doigts et pouce se fondent, une petite palme relie les
 * doigts à leur base, le bout est rond. L'avant-bras du corps s'arrête 3 cm avant le poignet (`clipForearm`) ; la main
 * reprend la même surface de là, avec un recouvrement de 4 mm et un fondu des poids de squelette.
 */
import { Vector3 } from 'three';
import { REGION } from '../../src/render/core/asset-contract.ts';
import type { Pose } from '../../src/render/riders/rider-pose.ts';
import { handFrame, palmSpec } from './hand.ts';
import type { MeshBuilder, Skin } from './mesh.ts';
import { Body, polygonize, simplify, smin, Tube, type Shape } from './sdf.ts';

/** Pas de la grille d'extraction : un doigt fait environ 7 cases de large. */
const CELL = 0.0025;
const TRIANGLES = 1700;
/** Plan de coupe en travers de l'avant-bras, en m devant le poignet (négatif : avant lui) : en deçà, c'est l'avant-bras du corps, au-delà la main. */
const WRIST_CUT = -0.03;
/** La main commence un peu en deçà de ce plan : les deux maillages se recouvrent de 4 mm, sans fente où l'on verrait le jour. */
const HAND_START = WRIST_CUT - 0.004;
/** De combien le poignet de la main déborde celui du corps : un liseré de 1,2 mm, comme un pli du poignet, plutôt qu'une fente. */
const BURY = -0.0012;

interface Finger {
  /** Décalage sur la ligne des jointures, du pouce vers l'auriculaire. */
  at: number;
  /** Recul de la jointure le long de la main (arc des jointures, le majeur en avant). */
  back: number;
  len: [number, number, number];
  r: number;
  /** Angle de chaque phalange sous l'axe de la main, cumulé, en radians. */
  bend: [number, number, number];
  /** Écart vers l'extérieur de la main, qui se resserre à mesure que le doigt se plie. */
  splay: number;
}

const FINGERS: Finger[] = [
  { at: -0.027, back: 0.003, len: [0.04, 0.024, 0.02], r: 0.0095, bend: [0.5, 1.05, 1.4], splay: -0.1 }, // index
  { at: -0.009, back: 0, len: [0.045, 0.028, 0.021], r: 0.0098, bend: [0.62, 1.2, 1.55], splay: 0 }, // majeur
  { at: 0.0095, back: 0.004, len: [0.041, 0.026, 0.02], r: 0.0092, bend: [0.78, 1.4, 1.75], splay: 0.1 }, // annulaire
  { at: 0.027, back: 0.011, len: [0.032, 0.02, 0.017], r: 0.0082, bend: [0.95, 1.6, 1.95], splay: 0.24 }, // auriculaire
];

/**
 * L'avant-bras du corps, coupé net sur le plan où la main commence : la main reprend la même surface à partir de là,
 * sans que les deux maillages se recouvrent.
 */
export function clipForearm(arm: Shape, pose: Pose, s: 'l' | 'r', mirror: 1 | -1): Shape {
  const { wr, d } = handFrame(pose, s, mirror, false);
  return {
    sdf: (x, y, z) => Math.max(arm.sdf(x, y, z), (x - wr.x) * d.x + (y - wr.y) * d.y + (z - wr.z) * d.z - WRIST_CUT),
    regionAt: (pt) => arm.regionAt(pt),
    skinAt: (pt) => arm.skinAt(pt),
  };
}

/** Chaîne de capsules à rayon variable : une phalange, un doigt, le pouce. */
class Limb implements Shape {
  readonly points: Vector3[];
  private readonly radii: number[];
  private readonly skin: Skin;

  constructor(points: Vector3[], radii: number[], skin: Skin) {
    this.points = points;
    this.radii = radii;
    this.skin = skin;
  }

  sdf(x: number, y: number, z: number): number {
    let best = Infinity;
    for (let i = 0; i + 1 < this.points.length; i++) {
      const a = this.points[i]!;
      const b = this.points[i + 1]!;
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const abz = b.z - a.z;
      const t = Math.min(1, Math.max(0, ((x - a.x) * abx + (y - a.y) * aby + (z - a.z) * abz) / (abx * abx + aby * aby + abz * abz)));
      const d = Math.hypot(x - (a.x + abx * t), y - (a.y + aby * t), z - (a.z + abz * t)) - (this.radii[i]! + (this.radii[i + 1]! - this.radii[i]!) * t);
      if (d < best) best = d;
    }
    return best;
  }

  regionAt() {
    return REGION.skin;
  }

  skinAt() {
    return this.skin;
  }
}

/**
 * Ajoute la main relâchée `s` à `b`, liée à l'os `hand_<s>`. Rend le bout de chaque doigt (de l'index à l'auriculaire),
 * le bout du pouce et le milieu de la ligne des jointures, pour les vérifications.
 */
export async function addRelaxedHand(
  b: MeshBuilder,
  pose: Pose,
  s: 'l' | 'r',
  mirror: 1 | -1,
  bone: (name: string) => number,
  arm: Shape,
): Promise<{ tips: Vector3[]; thumbTip: Vector3; knuckles: Vector3 }> {
  const hand = { bare: true, onHood: false };
  const skin: Skin = { joints: [bone(`hand_${s}`)], weights: [1] };
  const { wr, kn, d, back, lat } = handFrame(pose, s, mirror, false);

  const dir = (a: number, splay: number, k: number) => {
    const v = d.clone().multiplyScalar(Math.cos(a)).addScaledVector(back, -Math.sin(a));
    return v.multiplyScalar(Math.cos(splay * k)).addScaledVector(lat, Math.sin(splay * k)).normalize();
  };

  const limbs: Limb[] = [];
  const tips: Vector3[] = [];
  for (const f of FINGERS) {
    const base = kn.clone().addScaledVector(lat, f.at).addScaledVector(d, -f.back).addScaledVector(back, -0.002);
    const j1 = base.clone().addScaledVector(dir(f.bend[0], f.splay, 1), f.len[0]);
    const j2 = j1.clone().addScaledVector(dir(f.bend[1], f.splay, 0.5), f.len[1]);
    const tip = j2.clone().addScaledVector(dir(f.bend[2], f.splay, 0.2), f.len[2]);
    tips.push(tip);
    // Enfoui dans la paume, puis trois phalanges qui s'affinent ; le bout est la dernière sphère.
    limbs.push(new Limb([base.clone().addScaledVector(d, -0.018), base, j1, j2, tip], [f.r, f.r, f.r * 0.95, f.r * 0.88, f.r * 0.74], skin));
  }

  // Le pouce part du talon de la main, côté pouce, et s'écarte de l'index vers l'avant.
  const root = wr.clone().addScaledVector(d, 0.022).addScaledVector(lat, -0.028).addScaledVector(back, -0.01);
  const t1 = root.clone().addScaledVector(d.clone().multiplyScalar(0.8).addScaledVector(lat, -0.5).addScaledVector(back, -0.25).normalize(), 0.042);
  const t2 = t1.clone().addScaledVector(d.clone().multiplyScalar(0.85).addScaledVector(lat, -0.15).addScaledVector(back, -0.45).normalize(), 0.033);
  const thumb = new Limb([root.clone().addScaledVector(d, -0.01), root, t1, t2], [0.015, 0.0135, 0.0108, 0.0088], skin);
  // Le renflement à la base du pouce.
  const thenar = new Limb([root.clone().addScaledVector(d, -0.012), root.clone().addScaledVector(d, 0.014)], [0.017, 0.016], skin);

  const palm = new Tube(palmSpec(pose, s, mirror, bone, hand));
  // L'avant-bras du corps finit au poignet : celui-ci, un peu enfoncé, se fond dans la paume (comme le corps le faisait).
  const wrist: Shape = { sdf: (x, y, z) => arm.sdf(x, y, z) + BURY, regionAt: () => REGION.skin, skinAt: () => skin };
  const shapes: Shape[] = [palm, wrist, thenar, thumb, ...limbs];
  const shape = new Body(shapes, ([dpalm, dwrist, dn, dt, ...df], x, y, z) => {
    const dp = smin(dpalm!, dwrist!, 0.016);
    // Une petite palme relie les doigts à leur base ; ils restent séparés plus loin.
    let fingers = df[0]!;
    for (let i = 1; i < df.length; i++) fingers = smin(fingers, df[i]!, 0.005);
    const thumbMass = smin(dn!, dt!, 0.01);
    // Coupé net en travers du poignet : la surface s'arrête sur un plan, qui se perd dans l'avant-bras.
    const cut = HAND_START - ((x - wr.x) * d.x + (y - wr.y) * d.y + (z - wr.z) * d.z);
    return Math.max(smin(smin(dp, fingers, 0.009), thumbMass, 0.012), cut);
  });

  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const l of limbs.concat(thumb)) for (const p of l.points) { min.min(p); max.max(p); }
  min.min(wr.clone().addScaledVector(d, -0.05)).subScalar(0.03);
  max.addScalar(0.03);
  const dense = polygonize(shape, min, max, CELL);

  const P = (i: number) => new Vector3(dense.positions[i * 3]!, dense.positions[i * 3 + 1]!, dense.positions[i * 3 + 2]!);
  const points = Array.from({ length: dense.positions.length / 3 }, (_, i) => ({ p: P(i), r: REGION.skin }));
  const simple = await simplify(points, dense.indices, TRIANGLES, 0.0022);
  const g = new Vector3();
  b.addMesh(
    simple.points.map(({ p }) => {
      // Du plan de coupe au poignet, la peau passe de l'avant-bras à la main : le poignet se plie sans pli ni fente.
      const t = Math.min(1, Math.max(0, (p.clone().sub(wr).dot(d) - HAND_START) / -HAND_START));
      const k = t * t * (3 - 2 * t);
      const vertexSkin: Skin = k >= 1 ? skin : { joints: [bone(`forearm_${s}`), skin.joints[0]!], weights: [1 - k, k] };
      return { p, n: shape.gradient(p, g).clone(), region: REGION.skin, skin: vertexSkin };
    }),
    simple.indices,
  );
  return { tips, thumbTip: t2, knuckles: kn };
}
