/**
 * La main, d'une seule pièce et d'après l'anatomie d'une main d'homme adulte : 19 cm du poignet au bout du majeur,
 * 8,6 cm de large aux jointures (relevés anthropométriques de l'armée américaine, 2016), doigts d'environ 2 cm de
 * large, phalanges dans les rapports d'une vraie main (la deuxième fait les deux tiers de la première).
 *
 * Elle est faite comme une main : une paume bombée sur le dos et plus épaisse côté paume, les têtes des métacarpiens
 * en arc qui font les jointures, l'éminence du pouce (thénar) et celle du petit doigt (hypothénar), quatre doigts de
 * trois phalanges qui s'affinent, plus larges qu'épais et renflés aux articulations, un pouce qui part du bas de la
 * paume. Le tout est une seule surface implicite, extraite sur une grille de 2,5 mm puis simplifiée.
 *
 * Deux poses :
 * - `hood` : sur la cocotte (photographies de référence : mains de cyclistes sur leurs cocottes). La main la tient
 *   comme on serre une main ; rien n'y est posé au jugé : le poignet fléchit jusqu'à ce que la paume repose sur la
 *   cocotte, chaque articulation de chaque doigt part de sa flexion visée et se déplie si elle entrerait dans la
 *   cocotte (ou se ferme encore jusqu'à la toucher), et le pouce se tourne vers le flanc intérieur jusqu'à le toucher.
 * - `relaxed` : au repos (le coureur à pied, le cycliste debout au garage), doigts un peu écartés et enroulés, le
 *   petit doigt le plus fermé.
 *
 * L'avant-bras du corps s'arrête 3 cm avant le poignet (`clipForearm`) ; la main reprend la même surface de là, avec
 * un recouvrement et un fondu des poids du squelette (voir `bury`). Le gant n'est qu'une zone de couleur
 * (`REGION.glove`) coupée à mi-phalange, sans épaisseur : la même main sert gantée ou nue, sans rebord.
 */
import { Vector3 } from 'three';
import { REGION } from '../../src/render/core/asset-contract.ts';
import type { Pose } from '../../src/render/riders/rider-pose.ts';
import { HOOD_X, hoodDistance } from './bike.ts';
import type { MeshBuilder, Skin } from './mesh.ts';
import { Body, polygonize, simplify, smax, smin, splitRegions, type Shape } from './sdf.ts';

const vec = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y, p.z);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Pas de la grille d'extraction : un doigt fait environ 8 cases de large. */
const CELL = 0.0025;
const TRIANGLES = 3050;
/** Plan de coupe en travers de l'avant-bras, en m devant le poignet (négatif : avant lui) : en deçà, c'est l'avant-bras du corps, au-delà la main. */
const WRIST_CUT = -0.03;
/** La main commence 12 mm en deçà de ce plan, cachée dans l'avant-bras : les deux maillages se recouvrent, sans fente où l'on verrait le jour. */
const HAND_START = WRIST_CUT - 0.012;
/** Sur son dernier centimètre, l'avant-bras du corps s'amincit de 3 mm : son bout coupé, dentelé par la grille de 5 mm, finit caché dans la main. */
const SINK = 0.003;
const SINK_FROM = WRIST_CUT - 0.01;
/**
 * Où le poignet de la main passe par rapport au vrai avant-bras (positif : dedans). Autour du raccord, le corps
 * (`atWristSeam`) et le premier centimètre de la main gardent leurs sommets denses, à quelques dixièmes de
 * millimètre de la vraie surface : la
 * main part 1,5 mm dedans, cachée, et en sort en douceur pour passer à peine dehors (0,3 mm), ce qui suffit à couvrir
 * le bout du corps sans y faire de rebord ; elle se resserre ensuite sur le poignet.
 */
const bury = (u: number) => lerp(0.0015, -0.0003, smooth(HAND_START, HAND_START + 0.008, u)) + 0.001 * smooth(WRIST_CUT + 0.005, WRIST_CUT + 0.03, u);
/** Zone du raccord, le long de l'avant-bras : là, l'avant-bras du corps n'est pas simplifié. */
const SEAM_FROM = HAND_START - 0.012;
const SEAM_TO = HAND_START + 0.014;
/** Bord du gant sur l'avant-bras, en m avant le poignet (le même que la manchette du bras, `armTube`). */
const CUFF = -0.018;
/** Distance du poignet aux jointures du majeur. */
const MCP = 0.095;

export type HandGrip = 'hood' | 'relaxed';

export interface HandOptions {
  /** Gants courts (cycliste ; sans gants, le vestiaire peint la zone en peau) ou main nue (coureur à pied). */
  glove: boolean;
  /** Sur la cocotte, ou au repos. */
  grip: HandGrip;
}

/** Repère de l'os de la main : poignet, jointures, axe, dos et travers (du pouce vers l'auriculaire). */
export function handFrame(pose: Pose, s: 'l' | 'r', mirror: 1 | -1) {
  const wr = vec(pose.joints[`wrist_${s}`]);
  const kn = vec(pose.joints[`knuckle_${s}`]);
  const d = kn.clone().sub(wr).normalize();
  const out = new Vector3(mirror, 0, 0);
  // Dos de la main : vers le haut et un peu vers l'extérieur.
  const up = new Vector3(0, 1, 0).addScaledVector(out, 0.25);
  const back = up.addScaledVector(d, -up.dot(d)).normalize();
  const lat = back.clone().cross(d).normalize();
  if (lat.dot(out) < 0) lat.negate();
  // Le raccord se fait en travers de l'avant-bras, pas de la main : sinon une marche s'y voit quand le poignet plie.
  const along = wr.clone().sub(vec(pose.joints[`elbow_${s}`])).normalize();
  return { wr, kn, d, back, lat, along };
}

/** En travers du poignet, du pouce vers l'auriculaire : le grand axe de sa section, tournée avec la main qui le prolonge. */
export function wristAcross(pose: Pose, s: 'l' | 'r', mirror: 1 | -1, grip: HandGrip): Vector3 {
  const { wr, d, back, lat } = handFrame(pose, s, mirror);
  const hand = grip === 'hood' ? HOOD : RELAXED;
  return Frame.wrist(wr, d, back, lat, hand.dev, 0, hand.roll).W;
}

/**
 * L'avant-bras du corps, coupé net sur le plan où la main commence : la main reprend la même surface à partir de là,
 * sans que les deux maillages se recouvrent.
 */
export function clipForearm(arm: Shape, pose: Pose, s: 'l' | 'r', mirror: 1 | -1): Shape {
  const { wr, along: d } = handFrame(pose, s, mirror);
  return {
    sdf: (x, y, z) => {
      const u = (x - wr.x) * d.x + (y - wr.y) * d.y + (z - wr.z) * d.z;
      return Math.max(arm.sdf(x, y, z) + SINK * smooth(SINK_FROM, WRIST_CUT, u), u - WRIST_CUT);
    },
    regionAt: (pt) => arm.regionAt(pt),
    skinAt: (pt) => arm.skinAt(pt),
  };
}

/**
 * Vrai si le point est sur l'avant-bras, à hauteur du raccord avec la main : le corps y garde tous les sommets de son
 * maillage dense, que la simplification aplatirait de quelques millimètres (de quoi creuser une marche).
 */
export function atWristSeam(pose: Pose, s: 'l' | 'r', mirror: 1 | -1): (p: Vector3) => boolean {
  const { wr, along: d } = handFrame(pose, s, mirror);
  return (p) => {
    const u = (p.x - wr.x) * d.x + (p.y - wr.y) * d.y + (p.z - wr.z) * d.z;
    return u > SEAM_FROM && u < SEAM_TO && p.distanceToSquared(wr) < 0.08 * 0.08;
  };
}

/**
 * Part des poids propres de l'avant-bras (0 à 1) pour un sommet du corps : 1 sur les derniers centimètres avant la
 * main. Le corps mêle les poids des formes voisines ; mains le long des cuisses (pose debout), le bout de
 * l'avant-bras suivrait en partie les jambes au lieu de bouger avec la main qui le recouvre.
 */
export function forearmOwnership(pose: Pose, s: 'l' | 'r', mirror: 1 | -1): (p: Vector3) => number {
  const { wr, along: d } = handFrame(pose, s, mirror);
  return (p) => {
    if (p.distanceToSquared(wr) > 0.1 * 0.1) return 0;
    const u = (p.x - wr.x) * d.x + (p.y - wr.y) * d.y + (p.z - wr.z) * d.z;
    return smooth(SEAM_FROM - 0.04, SEAM_FROM, u);
  };
}

/** Mélange de deux jeux de poids, `t` pour le second ; quatre os au plus. */
export function mixSkins(a: Skin, b: Skin, t: number): Skin {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const acc = new Map<number, number>();
  a.joints.forEach((j, i) => acc.set(j, (acc.get(j) ?? 0) + (1 - t) * a.weights[i]!));
  b.joints.forEach((j, i) => acc.set(j, (acc.get(j) ?? 0) + t * b.weights[i]!));
  const top = [...acc.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4);
  const sum = top.reduce((x, [, w]) => x + w, 0);
  return { joints: top.map(([j]) => j), weights: top.map(([, w]) => w / sum) };
}

/** Repère de la paume après le poignet : en avant (F), dos (B), travers vers l'auriculaire (W). */
export class Frame {
  readonly o: Vector3;
  readonly F: Vector3;
  readonly B: Vector3;
  readonly W: Vector3;

  constructor(o: Vector3, F: Vector3, B: Vector3, W: Vector3) {
    this.o = o;
    this.F = F;
    this.B = B;
    this.W = W;
  }

  at(u: number, v: number, w: number): Vector3 {
    return this.o.clone().addScaledVector(this.F, u).addScaledVector(this.B, v).addScaledVector(this.W, w);
  }

  dir(u: number, v: number, w: number): Vector3 {
    return new Vector3().addScaledVector(this.F, u).addScaledVector(this.B, v).addScaledVector(this.W, w).normalize();
  }

  /** Le poignet plié : déviation vers l'auriculaire (`dev`), flexion côté paume (`flex`), puis rotation du dos vers l'auriculaire (`roll`). */
  static wrist(o: Vector3, d: Vector3, back: Vector3, lat: Vector3, dev: number, flex: number, roll: number): Frame {
    const F1 = d.clone().multiplyScalar(Math.cos(dev)).addScaledVector(lat, Math.sin(dev));
    const W1 = lat.clone().multiplyScalar(Math.cos(dev)).addScaledVector(d, -Math.sin(dev));
    const F2 = F1.clone().multiplyScalar(Math.cos(flex)).addScaledVector(back, -Math.sin(flex));
    const B2 = back.clone().multiplyScalar(Math.cos(flex)).addScaledVector(F1, Math.sin(flex));
    const B3 = B2.clone().multiplyScalar(Math.cos(roll)).addScaledVector(W1, Math.sin(roll));
    const W3 = W1.clone().multiplyScalar(Math.cos(roll)).addScaledVector(B2, -Math.sin(roll));
    return new Frame(o, F2, B3, W3);
  }
}

/**
 * Chaîne de phalanges : capsules à rayon variable, aplaties côté dos (un doigt est plus large qu'épais, l'ongle est
 * plat), un peu resserrées entre deux articulations (qui paraissent ainsi renflées). La zone gantée va de la base à
 * `gloveUntil` (longueur le long de la chaîne).
 */
class Chain implements Shape {
  private readonly starts: number[] = [];
  readonly points: Vector3[];
  private readonly radii: number[];
  /** Dos de chaque segment. */
  private readonly backs: Vector3[];
  /** Part de l'épaisseur gardée côté dos (1 : rond). */
  private readonly flat: number;
  private readonly skin: Skin;
  private readonly gloveUntil: number;

  constructor(points: Vector3[], radii: number[], backs: Vector3[], flat: number, skin: Skin, gloveUntil: number) {
    this.points = points;
    this.radii = radii;
    this.backs = backs;
    this.flat = flat;
    this.skin = skin;
    this.gloveUntil = gloveUntil;
    let acc = 0;
    for (let i = 0; i < points.length; i++) {
      this.starts.push(acc);
      if (i + 1 < points.length) acc += points[i]!.distanceTo(points[i + 1]!);
    }
  }

  private nearest(x: number, y: number, z: number): { d: number; s: number } {
    let best = Infinity;
    let bestS = 0;
    for (let i = 0; i + 1 < this.points.length; i++) {
      const a = this.points[i]!;
      const b = this.points[i + 1]!;
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const abz = b.z - a.z;
      const L2 = abx * abx + aby * aby + abz * abz;
      const t = Math.min(1, Math.max(0, ((x - a.x) * abx + (y - a.y) * aby + (z - a.z) * abz) / L2));
      const ex = x - (a.x + abx * t);
      const ey = y - (a.y + aby * t);
      const ez = z - (a.z + abz * t);
      const n = this.backs[i]!;
      // Côté dos, la distance s'étire : le doigt y est plat ; côté paume, la pulpe reste plus ronde.
      const along = ex * n.x + ey * n.y + ez * n.z;
      const k = along * (along > 0 ? 1 / this.flat - 1 : 1 / Math.sqrt(this.flat) - 1);
      const r = lerp(this.radii[i]!, this.radii[i + 1]!, t) * (1 - 0.05 * Math.sin(Math.PI * t));
      const d = Math.hypot(ex + n.x * k, ey + n.y * k, ez + n.z * k) - r;
      if (d < best) {
        best = d;
        bestS = this.starts[i]! + t * Math.sqrt(L2);
      }
    }
    return { d: best, s: bestS };
  }

  sdf(x: number, y: number, z: number): number {
    return this.nearest(x, y, z).d;
  }

  regionAt(p: Vector3) {
    return this.nearest(p.x, p.y, p.z).s < this.gloveUntil ? REGION.glove : REGION.skin;
  }

  skinAt() {
    return this.skin;
  }
}

/** Ellipsoïde orienté (distance approchée d'Inigo Quilez) : les éminences de la paume. */
function pad(center: Vector3, axes: [Vector3, Vector3, Vector3], radii: [number, number, number], skin: Skin, glove: boolean): Shape {
  return {
    sdf: (x, y, z) => {
      const dx = x - center.x;
      const dy = y - center.y;
      const dz = z - center.z;
      const l0 = (dx * axes[0].x + dy * axes[0].y + dz * axes[0].z) / radii[0];
      const l1 = (dx * axes[1].x + dy * axes[1].y + dz * axes[1].z) / radii[1];
      const l2 = (dx * axes[2].x + dy * axes[2].y + dz * axes[2].z) / radii[2];
      const k0 = Math.hypot(l0, l1, l2);
      const k1 = Math.hypot(l0 / radii[0], l1 / radii[1], l2 / radii[2]);
      return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(...radii);
    },
    regionAt: () => (glove ? REGION.glove : REGION.skin),
    skinAt: () => skin,
  };
}

interface Finger {
  /** Jointure : position dans la paume (avance, dos, travers). */
  mcp: [number, number, number];
  /** Longueur des trois phalanges, d'articulation à articulation (la dernière jusqu'au bout du doigt). */
  len: [number, number, number];
  /** Rayon à la jointure, aux deux articulations et au bout. */
  r: [number, number, number, number];
}

/** Index, majeur, annulaire, auriculaire : jointures en arc (le majeur en avant), voûte de la paume (les côtés plus bas). */
const FINGERS: Finger[] = [
  { mcp: [MCP - 0.003, -0.001, -0.025], len: [0.043, 0.025, 0.021], r: [0.0102, 0.0097, 0.0088, 0.0079] },
  { mcp: [MCP, 0.0, -0.006], len: [0.047, 0.029, 0.022], r: [0.0104, 0.0099, 0.009, 0.008] },
  { mcp: [MCP - 0.005, -0.001, 0.0125], len: [0.044, 0.028, 0.021], r: [0.0099, 0.0094, 0.0085, 0.0076] },
  { mcp: [MCP - 0.016, -0.004, 0.0285], len: [0.035, 0.021, 0.019], r: [0.0089, 0.0083, 0.0075, 0.0068] },
];
const THUMB = { len: [0.044, 0.032, 0.027], r: [0.0125, 0.0112, 0.0104, 0.0092] };

/** Pose d'un doigt : écart (vers l'auriculaire), puis flexion de chaque articulation par rapport à la précédente. */
type FingerPose = { splay: number; flex: [number, number, number] };

interface HandPose {
  /** Poignet : déviation vers l'auriculaire, flexion côté paume, rotation du dos vers l'auriculaire (radians). */
  dev: number;
  flex: number;
  roll: number;
  fingers: FingerPose[];
  /** Pouce : direction du métacarpien (avance, dos, travers) et flexion de ses deux articulations. */
  thumb: { dir: [number, number, number]; flex: [number, number] };
}

/** Au repos (photographie de référence : main d'homme détendue) : doigts enroulés, de plus en plus vers l'auriculaire. */
const RELAXED: HandPose = {
  dev: 0,
  flex: 0.05,
  roll: 0,
  fingers: [
    { splay: -0.06, flex: [0.45, 0.6, 0.35] },
    { splay: -0.01, flex: [0.55, 0.65, 0.35] },
    { splay: 0.05, flex: [0.7, 0.68, 0.38] },
    { splay: 0.14, flex: [0.85, 0.7, 0.4] },
  ],
  thumb: { dir: [0.78, -0.3, -0.55], flex: [0.25, 0.3] },
};

/**
 * Sur la cocotte (photographies de référence : coureurs assis dans le peloton) : le poignet droit, la paume posée sur
 * le dessus derrière le bec, le dos tourné vers le haut et le dehors (1 rad) ; les quatre doigts se referment devant
 * et sur le flanc extérieur, le pouce tient le flanc intérieur. Ce sont des flexions visées : le poignet (à peine),
 * chaque articulation et le pouce sont ensuite réglés au contact (`closeOn`).
 */
const HOOD: HandPose = {
  dev: 0.1,
  flex: 0,
  roll: 1,
  fingers: [
    { splay: -0.05, flex: [1.1, 1.35, 0.85] },
    { splay: -0.01, flex: [1.15, 1.35, 0.95] },
    { splay: 0.04, flex: [1.2, 1.35, 0.85] },
    { splay: 0.1, flex: [1.25, 1.35, 0.85] },
  ],
  thumb: { dir: [0.65, -0.7, -0.3], flex: [0.3, 0.3] },
};

/** Bornes de chaque articulation : dépliée au plus, pliée au plus. */
const LIMITS = [
  { lo: -0.3, hi: 1.5 },
  { lo: 0.05, hi: 1.7 },
  { lo: 0.05, hi: 1.0 },
];
/** De combien une articulation libre se ferme encore pour venir serrer la cocotte. */
const GRASP = 0.6;
/** Au contact, la peau s'enfonce un peu : pas de jour entre la main et la cocotte. */
const PRESS = -0.0015;

/**
 * Avance la chaîne d'un doigt de `start` : rend ses articulations et le dos de chaque phalange. La phalange d'indice
 * `tip` s'arrête au centre de la pulpe : la sphère du bout fait le reste.
 */
function chainOf(start: Vector3, base: Vector3, B: Vector3, flex: number[], len: number[], tipR: number, tip: number) {
  const pts = [start.clone()];
  const backs: Vector3[] = [];
  let th = 0;
  for (let j = 0; j < flex.length; j++) {
    th += flex[j]!;
    const dir = base.clone().multiplyScalar(Math.cos(th)).addScaledVector(B, -Math.sin(th));
    backs.push(base.clone().multiplyScalar(Math.sin(th)).addScaledVector(B, Math.cos(th)));
    pts.push(pts[j]!.clone().addScaledVector(dir, j === tip ? len[j]! - tipR * 0.9 : len[j]!));
  }
  return { pts, backs };
}

/** Plus petit écart entre un segment (capsule à rayon variable) et l'obstacle. */
function clearance(dist: (p: Vector3) => number, a: Vector3, b: Vector3, ra: number, rb: number): number {
  let m = Infinity;
  for (let i = 1; i <= 6; i++) {
    const t = i / 6;
    m = Math.min(m, dist(a.clone().lerp(b, t)) - lerp(ra, rb, t));
  }
  return m;
}

/**
 * Règle une articulation au contact de l'obstacle, en partant de la flexion visée `aim` : si elle s'y enfonce, elle
 * se déplie jusqu'à le quitter (pas en deçà de `lo`) ; si elle est libre, elle se ferme encore de `grasp` au plus
 * jusqu'à le toucher, et sinon garde `aim`.
 */
function closeOn(test: (angle: number) => number, aim: number, lo: number, hi: number, grasp = GRASP): number {
  const step = 0.02;
  if (test(aim) < PRESS) {
    for (let a = aim; a >= lo; a -= step) if (test(a) >= PRESS) return a;
    return lo;
  }
  for (let a = aim; a <= Math.min(hi, aim + grasp); a += step) if (test(a) < PRESS) return Math.max(aim, a - step);
  return aim;
}

/** Épaisseurs de la paume le long de la main : côté dos, côté paume, demi-largeurs côté pouce et côté auriculaire. */
const palmDorsal = (u: number) => lerp(0.0125, 0.0098, clamp01(u / MCP));
const palmPalmar = (u: number) => lerp(0.0135, 0.0158, smooth(0, 0.05, u)) - 0.002 * smooth(0.07, MCP, u);
const palmThumbSide = (u: number) => lerp(0.024, 0.033, smooth(0, 0.075, u));
const palmPinkySide = (u: number) => lerp(0.026, 0.036, smooth(0, 0.06, u));
/** Arc des jointures, du bord du pouce au bord de l'auriculaire : où la paume s'arrête devant. */
const FRONT_W = [-0.034, ...FINGERS.map((g) => g.mcp[2]), 0.037];
const FRONT_U = [MCP - 0.01, ...FINGERS.map((g) => g.mcp[0]), MCP - 0.026];
function palmFront(w: number): number {
  for (let i = 0; i + 1 < FRONT_W.length; i++) if (w <= FRONT_W[i + 1]!) return lerp(FRONT_U[i]!, FRONT_U[i + 1]!, clamp01((w - FRONT_W[i]!) / (FRONT_W[i + 1]! - FRONT_W[i]!)));
  return FRONT_U[FRONT_U.length - 1]!;
}

/** La paume : une section aux coins ronds qui s'élargit vers les jointures, arrondie devant le long de leur arc. */
function palmShape(f: Frame, skin: Skin, glove: boolean): Shape {
  const n = 2.6;
  return {
    sdf: (x, y, z) => {
      const px = x - f.o.x;
      const py = y - f.o.y;
      const pz = z - f.o.z;
      const u = px * f.F.x + py * f.F.y + pz * f.F.z;
      const v = px * f.B.x + py * f.B.y + pz * f.B.z;
      const w = px * f.W.x + py * f.W.y + pz * f.W.z;
      const uc = Math.min(MCP, Math.max(0, u));
      const h = v > 0 ? palmDorsal(uc) : palmPalmar(uc);
      const side = w < 0 ? palmThumbSide(uc) : palmPinkySide(uc);
      // Dos de la main bombé en travers : il retombe vers les bords.
      const vv = v > 0 ? v + 0.004 * (w / side) ** 2 : v;
      const q = ((Math.abs(vv) / h) ** n + (Math.abs(w) / side) ** n) ** (1 / n);
      let d = (q - 1) * Math.min(h, side);
      d = smax(d, u - palmFront(w) - 0.002, 0.014);
      d = smax(d, -0.012 - u, 0.01);
      return d;
    },
    regionAt: () => (glove ? REGION.glove : REGION.skin),
    skinAt: () => skin,
  };
}

interface Built {
  frame: Frame;
  fingers: { pts: Vector3[]; backs: Vector3[] }[];
  thumb: { pts: Vector3[]; backs: Vector3[] };
}

/** Pose les doigts (et le pouce) dans le repère de la paume, en fermant chaque articulation sur `obstacle` s'il y en a un. */
function poseHand(f: Frame, pose: HandPose, obstacle?: (p: Vector3) => number, thumbTarget?: Vector3): Built {
  const fingers = FINGERS.map((g, i) => {
    const fp = pose.fingers[i]!;
    const base = f.F.clone().multiplyScalar(Math.cos(fp.splay)).addScaledVector(f.W, Math.sin(fp.splay));
    const mcp = f.at(...g.mcp);
    const flex = [...fp.flex];
    if (obstacle) {
      for (let j = 0; j < 3; j++) {
        const test = (a: number) => {
          const trial = flex.slice(0, j + 1);
          trial[j] = a;
          const { pts } = chainOf(mcp, base, f.B, trial, g.len, g.r[3], 2);
          return clearance(obstacle, pts[j]!, pts[j + 1]!, g.r[j]!, g.r[j + 1]!);
        };
        flex[j] = closeOn(test, flex[j]!, LIMITS[j]!.lo, LIMITS[j]!.hi);
      }
    }
    const c = chainOf(mcp, base, f.B, flex, g.len, g.r[3], 2);
    // La chaîne commence enfouie dans la paume, en deçà de la jointure.
    return { pts: [mcp.clone().addScaledVector(base, -0.014), ...c.pts], backs: [c.backs[0]!, ...c.backs] };
  });

  // Le pouce part du bas de la paume, côté pouce ; son ongle regarde vers le dehors et le haut.
  const cmc = f.at(0.02, -0.007, -0.019);
  const [tu, tv, tw] = pose.thumb.dir;
  let m = f.dir(tu, tv, tw);
  if (obstacle && thumbTarget) {
    // Le pouce se tourne vers sa cible (le flanc intérieur de la cocotte) tant qu'il n'y entre pas : il l'enserre.
    const aim = thumbTarget.clone().sub(cmc).normalize();
    const toward = (a: number) => m.clone().lerp(aim, a).normalize();
    m = toward(closeOn((a) => clearance(obstacle, cmc, cmc.clone().addScaledVector(toward(a), THUMB.len[0]), THUMB.r[0], THUMB.r[1]), 1, 0, 1, 0));
  }
  const nail = f.B.clone().multiplyScalar(0.75).addScaledVector(f.W, -0.66);
  nail.addScaledVector(m, -nail.dot(m)).normalize();
  const mcpT = cmc.clone().addScaledVector(m, THUMB.len[0]);
  const tlen = THUMB.len.slice(1);
  const tflex = [...pose.thumb.flex];
  if (obstacle) {
    for (let j = 0; j < 2; j++) {
      const test = (a: number) => {
        const trial = tflex.slice(0, j + 1);
        trial[j] = a;
        const { pts } = chainOf(mcpT, m, nail, trial, tlen, THUMB.r[3], 1);
        return clearance(obstacle, pts[j]!, pts[j + 1]!, THUMB.r[j + 1]!, THUMB.r[j + 2]!);
      };
      tflex[j] = closeOn(test, tflex[j]!, -0.2, 1.2);
    }
  }
  const t = chainOf(mcpT, m, nail, tflex, tlen, THUMB.r[3], 1);
  const thumb = { pts: [cmc, ...t.pts], backs: [nail, ...t.backs] };
  return { frame: f, fingers, thumb };
}

/** Points du dessous de la paume, pour la poser sur la cocotte. */
function palmUnderside(f: Frame): Vector3[] {
  const pts: Vector3[] = [];
  for (let u = 0.02; u <= MCP; u += 0.01) for (let w = -0.024; w <= 0.03; w += 0.009) pts.push(f.at(u, -palmPalmar(u), w));
  return pts;
}

/**
 * Pose de la main sur la cocotte : le poignet fléchit jusqu'à ce que le dessous de la paume la touche, puis les doigts
 * et le pouce se ferment dessus.
 */
function onHood(wr: Vector3, d: Vector3, back: Vector3, lat: Vector3, mirror: 1 | -1): Built {
  const dist = hoodDistance(mirror);
  const frameAt = (flex: number) => Frame.wrist(wr, d, back, lat, HOOD.dev, flex, HOOD.roll);
  const palmGap = (flex: number) => Math.min(...palmUnderside(frameAt(flex)).map(dist));
  // Le poignet reste droit (Tom : « très cassés ») : il ne bouge que de quelques degrés pour poser la paume ; c'est la
  // place du poignet (`handTargets`) qui met la main sur la cocotte. Le pouce vise le flanc intérieur.
  const inner = new Vector3(mirror * (HOOD_X - 0.03), 0.855, 0.62);
  return poseHand(frameAt(closeOn(palmGap, -0.15, -0.15, 0.22, 0.37)), HOOD, dist, inner);
}

/** Où sont la main et ses doigts : le repère de la paume, le bout de chaque doigt (de l'index à l'auriculaire), du pouce, et le milieu des jointures. */
export interface HandPlacement {
  frame: Frame;
  tips: Vector3[];
  thumbTip: Vector3;
  knuckles: Vector3;
  /** Les articulations de chaque doigt, de la jointure au bout. */
  joints: Vector3[][];
}

/**
 * Ajoute la main `s` à `b`, liée à l'os `hand_<s>` et raccordée à l'avant-bras `arm` (le tube du bras, non coupé).
 */
export async function addHand(
  b: MeshBuilder,
  pose: Pose,
  s: 'l' | 'r',
  mirror: 1 | -1,
  bone: (name: string) => number,
  arm: Shape,
  opts: HandOptions,
): Promise<HandPlacement> {
  const skin: Skin = { joints: [bone(`hand_${s}`)], weights: [1] };
  const { wr, d, back, lat, along } = handFrame(pose, s, mirror);
  const built = opts.grip === 'hood' ? onHood(wr, d, back, lat, mirror) : poseHand(Frame.wrist(wr, d, back, lat, RELAXED.dev, RELAXED.flex, RELAXED.roll), RELAXED);
  const f = built.frame;
  const glove = opts.glove;

  const fingers = built.fingers.map((c, i) => {
    const g = FINGERS[i]!;
    // Gant court : la première phalange couverte à moitié (la chaîne commence 14 mm sous la jointure).
    return new Chain(c.pts, [g.r[0] * 0.95, ...g.r], c.backs, 0.84, skin, glove ? 0.014 + 0.55 * g.len[0] : -1);
  });
  const thumb = new Chain(built.thumb.pts, THUMB.r, built.thumb.backs, 0.86, skin, glove ? THUMB.len[0] + 0.5 * THUMB.len[1] : -1);
  const palm = palmShape(f, skin, glove);
  // Éminence du pouce, le long de son métacarpien, côté paume ; celle de l'auriculaire, le long du bord de la main.
  const tm = built.thumb.pts[1]!.clone().sub(built.thumb.pts[0]!).normalize();
  const tb = f.B.clone().addScaledVector(tm, -f.B.dot(tm)).normalize();
  const thenar = pad(
    built.thumb.pts[0]!.clone().lerp(built.thumb.pts[1]!, 0.42).addScaledVector(f.B, -0.008).addScaledVector(f.W, 0.004),
    [tm, tb, tb.clone().cross(tm).normalize()],
    [0.029, 0.012, 0.015],
    skin,
    glove,
  );
  const hypothenar = pad(f.at(0.048, -0.006, 0.027), [f.F, f.B, f.W], [0.036, 0.011, 0.0095], skin, glove);
  // L'avant-bras du corps finit au poignet : la main reprend sa surface (`bury`), qui se fond dans la paume.
  const u0 = (x: number, y: number, z: number) => (x - wr.x) * along.x + (y - wr.y) * along.y + (z - wr.z) * along.z;
  const wrist: Shape = {
    sdf: (x, y, z) => arm.sdf(x, y, z) + bury(u0(x, y, z)),
    regionAt: (p) => (glove && u0(p.x, p.y, p.z) > CUFF ? REGION.glove : REGION.skin),
    skinAt: () => skin,
  };

  const shapes: Shape[] = [palm, wrist, thenar, hypothenar, thumb, ...fingers];
  // Sur la cocotte, la chair s'y écrase : la peau n'y entre pas de plus de 2 mm (les fondus entre doigts, si).
  const pressed = opts.grip === 'hood' ? hoodDistance(mirror) : undefined;
  const at = new Vector3();
  const body = new Body(shapes, ([dp, dw, dt, dh, dth, ...df], x, y, z) => {
    let hand = smin(dp!, dt!, 0.012);
    hand = smin(hand, dh!, 0.01);
    // La fusion avec le poignet gonfle la surface : elle s'efface vers le plan de coupe, où la main doit sortir de l'avant-bras à fleur.
    hand = smin(hand, dw!, 0.0005 + 0.018 * smooth(WRIST_CUT, WRIST_CUT + 0.022, u0(x, y, z)));
    // Une petite palme relie les doigts à leur base ; ils restent séparés plus loin.
    let fing = df[0]!;
    for (let i = 1; i < df.length; i++) fing = smin(fing, df[i]!, 0.004);
    hand = smin(hand, fing, 0.009);
    hand = smin(hand, dth!, 0.012);
    // Coupé net en travers du poignet : la surface s'arrête sur un plan, qui se perd dans l'avant-bras.
    if (pressed) hand = Math.max(hand, -0.002 - pressed(at.set(x, y, z)));
    return Math.max(hand, HAND_START - u0(x, y, z));
  });
  // La zone de couleur suit la forme la plus proche, sauf au poignet : là, c'est la manchette du gant qui décide.
  body.resolveRegion = (p, dom) => (dom === wrist || u0(p.x, p.y, p.z) < 0.004 ? wrist.regionAt(p) : dom.regionAt(p));

  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const c of [...built.fingers, built.thumb]) for (const p of c.pts) { min.min(p); max.max(p); }
  for (const p of [wr.clone().addScaledVector(along, HAND_START), f.at(MCP, 0, -0.04), f.at(MCP, 0, 0.04)]) { min.min(p); max.max(p); }
  min.subScalar(0.03);
  max.addScalar(0.03);
  const dense = polygonize(body, min, max, CELL);
  const split = glove
    ? splitRegions(body, dense.positions, dense.indices)
    : {
        points: Array.from({ length: dense.positions.length / 3 }, (_, i) => ({ p: new Vector3().fromArray(dense.positions, i * 3), r: REGION.skin })),
        indices: dense.indices,
      };
  // Erreur relative à l'étendue de la main (une vingtaine de cm) : 0,6 mm au plus.
  // Les premiers 7 mm de la main, où elle sort de l’avant-bras, gardent leur maillage dense : simplifié, il s'y froisserait.
  const simple = await simplify(split.points, split.indices, TRIANGLES, 0.003, (p) => u0(p.x, p.y, p.z) < HAND_START + 0.007);
  const g = new Vector3();
  const forearm = new Body([arm], ([da]) => da!);
  const ga = new Vector3();
  b.addMesh(
    simple.points.map(({ p, r }) => {
      const u = u0(p.x, p.y, p.z);
      // Là où elle recouvre l'avant-bras du corps, la main en prend les poids : les deux surfaces bougent ensemble et
      // restent à fleur quand le poignet se plie. Au-delà, la peau passe en douceur de l'avant-bras à la main.
      const t = clamp01((u - HAND_START) / -HAND_START);
      const k = t * t * (3 - 2 * t);
      const own: Skin = k >= 1 ? skin : { joints: [bone(`forearm_${s}`), skin.joints[0]!], weights: [1 - k, k] };
      const vertexSkin = mixSkins(arm.skinAt(p), own, smooth(WRIST_CUT, WRIST_CUT + 0.012, u));
      // Au raccord, l'éclairage de l'avant-bras du corps : la sortie de la main n'y dessine pas d'anneau.
      const n = body.gradient(p, g).clone();
      const lit = smooth(HAND_START + 0.006, SEAM_TO, u);
      if (lit < 1) n.lerp(forearm.gradient(p, ga), 1 - lit).normalize();
      return { p, n, region: r, skin: vertexSkin };
    }),
    simple.indices,
  );
  const joints = built.fingers.map((c) => c.pts.slice(1));
  return {
    frame: f,
    tips: joints.map((j) => j[j.length - 1]!),
    thumbTip: built.thumb.pts[built.thumb.pts.length - 1]!,
    knuckles: joints[1]![0]!.clone().lerp(joints[2]![0]!, 0.5),
    joints,
  };
}
