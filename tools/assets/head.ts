/**
 * Tête, cheveux, casque, sangles et lunettes.
 *
 * Le visage vient d'une tête modelée à la main (heads/, base CC0 retouchée dans Blender), peinte sommet par sommet :
 * sa surface est fondue avec le cou du corps comme les autres surfaces implicites, puis extraite finement (1 mm). Les
 * yeux sont de vraies sphères, la coupe de cheveux s'écrase sous la coiffure.
 *
 * Repère local de la tête : origine au niveau des conduits auditifs, x vers la gauche, y vers le haut de la tête,
 * z vers le visage. Toutes les cotes ci-dessous sont dans ce repère, en mètres.
 */
import { Vector3 } from 'three';
import { REGION } from '../../src/render/core/asset-contract.ts';
import type { Pose } from '../../src/render/riders/rider-pose.ts';
import { MeshBuilder, oval, polyline, smooth, keys, type Skin } from './mesh.ts';
import { Body, largestPiece, polygonize, simplify, smax, smin, splitRegions, Tube, type Shape } from './sdf.ts';
import { buildGlasses, type GlassesModel } from './glasses.ts';
import { DEFAULT_LINEAR, srgbToLinear } from './gltf.ts';
import { FIGURE, type FaceShape } from './figure.ts';
import { HEADS, type HeadPart } from './heads/heads.ts';
import { meshSdf, nearestOnMesh } from './mesh-sdf.ts';

/** Le visage de l'homme : celui que prennent les fonctions quand on ne leur en donne pas. */
const M = FIGURE.m.face;

const vec = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y, p.z);

/**
 * Agrandissement de la tête (visage, casque, lunettes) par rapport aux cotes d'un adulte : le style arcade veut
 * une tête un peu grosse, qui se lit de loin. Les cotes de ce fichier restent celles d'une tête réelle ; seul le
 * passage du repère de la tête au monde applique ce facteur.
 */
export const HEAD_SCALE = 1.07;
/** Poids des normales dans la simplification de la tête (voir `extract`). */
const HEAD_NORMAL_WEIGHT = 0.5;
/** Poids de la peinture dans la simplification : assez pour garder le bord des sourcils et des lèvres. */
const PAINT_WEIGHT = 1.5;
/** Triangles de la tête : assez pour les lèvres, les paupières et le bord des sourcils peints. */
const HEAD_TRIANGLES = 16000;
const K = HEAD_SCALE;

/** Repère de la tête dans la pose de référence. */
export function headFrame(pose: Pose) {
  const base = vec(pose.joints.headBase);
  const axis = vec(pose.joints.headTop).sub(base).normalize();
  const face = new Vector3(0, 0, 1).addScaledVector(axis, -axis.z).normalize();
  const left = axis.clone().cross(face).normalize();
  const origin = base.clone().addScaledVector(axis, 0.035 * K);
  return { origin, axis, face, left, base };
}

export type Frame = ReturnType<typeof headFrame>;
type V3 = [number, number, number];

/* ---------- Primitives de distance (repère local) ---------- */

const len3 = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function sphere(x: number, y: number, z: number, c: V3, r: number) {
  return len3(x - c[0], y - c[1], z - c[2]) - r;
}

/** Segment arrondi de rayon variable (de `ra` en `a` à `rb` en `b`). */
function capsule(x: number, y: number, z: number, a: V3, b: V3, ra: number, rb = ra) {
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const bz = b[2] - a[2];
  const px = x - a[0];
  const py = y - a[1];
  const pz = z - a[2];
  const t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  return len3(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
}

/** Soustraction adoucie : creuse `b` dans `a`. */
const carve = (a: number, b: number, k: number) => smax(a, -b, k);

const unit = (v: V3): V3 => {
  const l = len3(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};

type Sdf = (x: number, y: number, z: number) => number;

/* ---------- Tête modelée ---------- */

/** Centre d'un globe oculaire : sa demi-distance à l'autre vient du visage (`eye.x`). */
export const EYE_C: V3 = [0.0323, 0.0112, 0.0845];
/** Haut de l'oreille : EAR_C.y + 27 mm, là où se posent les branches des lunettes. */
export const EAR_C: V3 = [0.076, -0.009, -0.002];

/** Boîte de la distance à la tête modelée : la tête et le haut du cou. */
const HEAD_BOX: [V3, V3] = [[-0.11, -0.19, -0.15], [0.11, 0.15, 0.15]];

const modelSdfs = new Map<FaceShape['head'], Sdf>();
/** Distance à la peau de la tête modelée (calculée une fois par tête). */
function modelSdf(f: FaceShape): Sdf {
  let s = modelSdfs.get(f.head);
  if (!s) modelSdfs.set(f.head, (s = meshSdf(HEADS[f.head].skin, HEAD_BOX[0], HEAD_BOX[1], 0.0012, { band: 0.0035, parity: true })));
  return s;
}

/**
 * Le cou du modèle s'arrête sous la mâchoire, sur un plan incliné (bas devant, sous le menton ; haut à la nuque) : plus
 * bas, c'est le cou du corps, incliné selon la pose.
 */
const NECK_CUT = { y: -0.099, slope: 0.36 };
const neckCut = (y: number, z: number) => (NECK_CUT.y - NECK_CUT.slope * z - y) / Math.hypot(1, NECK_CUT.slope);

/** Peau de la tête, sans les globes des yeux. */
export const skinSdf = (x: number, y: number, z: number, f: FaceShape = M) => smax(modelSdf(f)(x, y, z), neckCut(y, z), 0.012);

/** Tête pleine, globes compris : ce que les lunettes doivent laisser libre. */
export const headSdf = (x: number, y: number, z: number, f: FaceShape = M) =>
  Math.min(skinSdf(x, y, z, f), sphere(Math.abs(x), y, z, [f.eye.x, EYE_C[1], EYE_C[2]], f.eye.radius));

const lookups = new WeakMap<HeadPart, ReturnType<typeof nearestOnMesh>>();
function nearest(part: HeadPart) {
  let n = lookups.get(part);
  if (!n) lookups.set(part, (n = nearestOnMesh(part)));
  return n;
}

/** Écart relatif d'une couleur linéaire à celle de sa zone (`paint`, mesh.ts). */
const paintOf = (colour: ArrayLike<number>, region: number): V3 => {
  const base = DEFAULT_LINEAR[region]!;
  return [colour[0]! / base[0]! - 1, colour[1]! / base[1]! - 1, colour[2]! / base[2]! - 1];
};
const linearOf = (hex: number): V3 => [srgbToLinear(((hex >> 16) & 255) / 255), srgbToLinear(((hex >> 8) & 255) / 255), srgbToLinear((hex & 255) / 255)];

/** Sur les lèvres, la peinture se lit en moyenne sur cette hauteur (mètres, et le poids de chaque prise). */
const LIP_TAPS = [[-0.0014, 1], [-0.0007, 2], [0, 3], [0.0007, 2], [0.0014, 1]] as const;
const ONE_TAP = [[0, 1]] as const;

/**
 * Peinture de la peau en un point (repère de la tête) : celle du modèle au plus près, qui s'efface sur le cou du corps.
 * Le trait entre les lèvres est plus fin que les triangles : lu point par point il sortait en pointillé, il est élargi.
 */
export function skinPaint(x: number, y: number, z: number, f: FaceShape = M): V3 {
  const part = HEADS[f.head].skin;
  const at = nearest(part);
  const u = Math.abs(x) / f.mouth.half;
  const onLips = u < 1.15 && z > 0.07 && Math.abs(y - f.mouth.y - f.mouth.smile * u * u) < 0.004;
  const colour = [0, 0, 0];
  let distance = Infinity;
  let total = 0;
  for (const [dy, w] of onLips ? LIP_TAPS : ONE_TAP) {
    const hit = at(x, y + dy, z);
    for (let c = 0; c < 3; c++) colour[c]! += w * hit.ids.reduce((s, id, k) => s + hit.weights[k]! * part.colours[id * 3 + c]!, 0);
    total += w;
    if (!dy) distance = hit.distance;
  }
  for (let c = 0; c < 3; c++) colour[c]! /= total;
  const fade = 1 - smooth(0.004, 0.014, distance);
  const paint = paintOf(colour, REGION.skin);
  return [paint[0] * fade, paint[1] * fade, paint[2] * fade];
}

/* ---------- Yeux ---------- */

/** Direction du regard (repère de la tête), selon la pose : droit devant, un peu vers le bas (la route à quelques mètres). */
export function gazeFor(F: Frame): V3 {
  const look = new Vector3(0, -0.12, 1).normalize();
  // La tête penchée sur le vélo, regarder la route lèverait les iris sous les paupières (regard absent) : ils restent
  // à peu près au milieu de l'œil.
  const lift = Math.min(GAZE_UP, Math.max(-0.12, look.dot(F.axis) / look.dot(F.face)));
  return unit([0, lift, 1]);
}

/** Le plus haut que le regard monte par rapport au visage (tangente de l'angle). */
export const GAZE_UP = 0.02;

/** Part de l'iris que couvre la pupille. */
const PUPIL = 0.4;

/**
 * Globes des yeux, construits à part en vraies sphères : la pupille et l'iris sont des anneaux exacts autour du regard.
 * L'iris est peint (clair au centre, cerné, ombré par la paupière) et porte un point de lumière : c'est lui qui donne
 * vie au regard. Seule la calotte avant est utile : le reste est caché dans l'orbite.
 */
export function buildEyes(b: MeshBuilder, F: Frame, headBone: number, gaze: V3, f: FaceShape = M) {
  const g = new Vector3(...gaze).normalize();
  const u = new Vector3(1, 0, 0).addScaledVector(g, -g.x).normalize();
  const v = new Vector3().crossVectors(g, u);
  const { radius: R, iris: A, x: EX, colour } = f.eye;
  const iris = linearOf(colour);
  // Anneaux (angle autour du regard, zone, clarté de l'iris) : dédoublés à chaque limite de couleur, pour un bord net.
  const rings: [number, number, number][] = [
    [PUPIL * A * 0.5, REGION.pupil, 0],
    [PUPIL * A, REGION.pupil, 0],
    [PUPIL * A, REGION.iris, 1.28],
    [0.62 * A, REGION.iris, 1.07],
    [0.84 * A, REGION.iris, 0.82],
    [0.84 * A, REGION.iris, 0.34],
    [A, REGION.iris, 0.3],
    [A, REGION.eyeWhite, 0],
    [0.75, REGION.eyeWhite, 0],
    [1.0, REGION.eyeWhite, 0],
    [1.3, REGION.eyeWhite, 0],
    [1.65, REGION.eyeWhite, 0],
  ];
  const SEG = 40;
  const skin = { joints: [headBone], weights: [1] };
  const worldDir = (d: Vector3) => F.left.clone().multiplyScalar(d.x).addScaledVector(F.axis, d.y).addScaledVector(F.face, d.z).normalize();
  type Vertex = { p: Vector3; n: Vector3; region: number; skin: typeof skin; paint: number[] };
  for (const s of [1, -1]) {
    const c = new Vector3(s * EX, EYE_C[1], EYE_C[2]);
    const verts: Vertex[] = [];
    const idx: number[] = [];
    const at = (a: number, th: number, region: number, shade: number, lift = 0) => {
      const d = u.clone().multiplyScalar(Math.sin(a) * Math.cos(th)).addScaledVector(v, Math.sin(a) * Math.sin(th)).addScaledVector(g, Math.cos(a));
      const l = c.clone().addScaledVector(d, R + lift);
      // Le haut de l'iris reste dans l'ombre de la paupière.
      const lid = 1 - 0.38 * Math.max(0, Math.sin(th)) * Math.min(1, a / A);
      const paint = region === REGION.iris ? paintOf(iris.map((k) => k * shade * lid), region) : [0, 0, 0];
      return verts.push({ p: toWorld(F, [l.x, l.y, l.z]), n: worldDir(d), region, skin, paint }) - 1;
    };
    const tri = (a: number, b2: number, c2: number) => {
      // Sens direct vu de l'extérieur, quel que soit le côté.
      const [pa, pb, pc] = [verts[a]!.p, verts[b2]!.p, verts[c2]!.p];
      const n = new Vector3().subVectors(pb, pa).cross(new Vector3().subVectors(pc, pa));
      if (n.dot(verts[a]!.n) < 0) idx.push(a, c2, b2);
      else idx.push(a, b2, c2);
    };
    const pole = at(0, 0, REGION.pupil, 0);
    let prev: number[] = [];
    rings.forEach(([a, region, shade], k) => {
      const ring = Array.from({ length: SEG }, (_, j) => at(a, (j / SEG) * Math.PI * 2, region, shade));
      if (k === 0) for (let j = 0; j < SEG; j++) tri(pole, ring[j]!, ring[(j + 1) % SEG]!);
      // Pas de bande entre deux anneaux confondus : l'anneau dédoublé reprend la suite.
      else if (a !== rings[k - 1]![0]) for (let j = 0; j < SEG; j++) {
        const j1 = (j + 1) % SEG;
        tri(prev[j]!, ring[j]!, ring[j1]!);
        tri(prev[j]!, ring[j1]!, prev[j1]!);
      }
      prev = ring;
    });
    // Point de lumière : en haut, du côté gauche du personnage pour les deux yeux, comme une même fenêtre reflétée.
    const [gx, gy] = [Math.asin(0.0021 / R), Math.asin(0.0024 / R)];
    const spot = (du: number, dv: number) => {
      const d = g.clone().addScaledVector(u, du).addScaledVector(v, dv).normalize();
      const l = c.clone().addScaledVector(d, R + 0.0004);
      return verts.push({ p: toWorld(F, [l.x, l.y, l.z]), n: worldDir(d), region: REGION.eyeWhite, skin, paint: paintOf([1, 1, 1], REGION.eyeWhite) }) - 1;
    };
    const centre = spot(gx, gy);
    const edge = Array.from({ length: 10 }, (_, j) => spot(gx + (0.0011 / R) * Math.cos((j / 10) * Math.PI * 2), gy + (0.0011 / R) * Math.sin((j / 10) * Math.PI * 2)));
    edge.forEach((e, j) => tri(centre, e, edge[(j + 1) % edge.length]!));
    b.addMesh(verts, idx);
  }
}

/* ---------- Cheveux et cils ---------- */

/** Marge des cheveux sous la coiffure : ils s'écrasent pour rester au moins à cette distance sous sa surface. */
const UNDER_GEAR = 0.0032;
/** Épaisseur en deçà de laquelle un cheveu écrasé ne descend plus : il disparaîtrait sous la peau. */
const HAIR_FLOOR = 0.0008;

/** Ajoute une partie du modèle telle quelle (`points` : ses sommets, repère de la tête), dans la zone des cheveux. */
function addPart(b: MeshBuilder, F: Frame, part: HeadPart, points: V3[], headBone: number) {
  const world = points.map((l) => toWorld(F, l));
  const normals = world.map(() => new Vector3());
  const I = part.indices;
  const n = new Vector3();
  const e = new Vector3();
  for (let t = 0; t < I.length; t += 3) {
    const [a, c, d] = [I[t]!, I[t + 1]!, I[t + 2]!];
    n.subVectors(world[c]!, world[a]!).cross(e.subVectors(world[d]!, world[a]!));
    for (const i of [a, c, d]) normals[i]!.add(n);
  }
  const skin = { joints: [headBone], weights: [1] };
  b.addMesh(
    world.map((p, i) => ({ p, n: normals[i]!.normalize(), region: REGION.hair, skin, paint: paintOf(part.colours.subarray(i * 3, i * 3 + 3), REGION.hair) })),
    I,
  );
}

const pointsOf = (part: HeadPart): V3[] => Array.from({ length: part.positions.length / 3 }, (_, i) => [part.positions[i * 3]!, part.positions[i * 3 + 1]!, part.positions[i * 3 + 2]!]);

/**
 * La coupe du visage `f` (repère de la tête). Sous `gear` (casque ou casquette), les cheveux se rabattent vers la peau
 * au lieu de traverser la coque ; là où elle ne couvre pas le crâne (pattes, nuque), ils gardent leur volume.
 */
export function hairPoints(f: FaceShape = M, gear?: Sdf): V3[] {
  const { hair, skin } = HEADS[f.head];
  const points = pointsOf(hair);
  if (!gear) return points;
  const near = nearest(skin);
  return points.map((p) => {
    const { ids, weights, distance } = near(...p);
    const anchor = [0, 1, 2].map((c) => ids.reduce((s, id, k) => s + weights[k]! * skin.positions[id * 3 + c]!, 0)) as V3;
    if (gear(...anchor) >= 0 || gear(...p) <= -UNDER_GEAR) return p;
    const at = (t: number): V3 => [p[0] + (anchor[0] - p[0]) * t, p[1] + (anchor[1] - p[1]) * t, p[2] + (anchor[2] - p[2]) * t];
    let lo = 0;
    let hi = Math.max(0, 1 - HAIR_FLOOR / Math.max(distance, 1e-6));
    if (gear(...at(hi)) > -UNDER_GEAR) return at(hi);
    for (let i = 0; i < 12; i++) {
      const m = (lo + hi) / 2;
      if (gear(...at(m)) > -UNDER_GEAR) lo = m;
      else hi = m;
    }
    return at(hi);
  });
}

/* ---------- Casque ---------- */

/**
 * Casque de route aéro moderne : coque basse et allongée, plus pleine qu'une ellipse (front droit, flancs
 * verticaux), dont la ligne de dessus descend vers un arrière tronqué net. Peu d'ouvertures, mais grandes : trois
 * prises d'air à l'avant, deux canaux sur le dessus, une fente au-dessus de chaque oreille et une sortie large sur
 * le pan arrière. Le bord suit le visage : au-dessus des sourcils, relevé autour de l'oreille, bas sur la nuque.
 */
const HELMET_C: V3 = [0, 0.042, -0.018];
/** Demi-largeur, demi-hauteur, demi-longueurs vers l'avant et vers l'arrière. */
const HELMET_R = { x: 0.098, y: 0.103, front: 0.134, back: 0.152 };
/** Exposant de la super-ellipse : 2 pour une ellipse, plus pour des épaules de coque marquées. */
const HELMET_N = 2.35;
/** Pan arrière : la coque est coupée par un plan à peine incliné, comme une queue de Kamm. */
const TAIL_Z = -0.143;
const tailZ = (y: number) => TAIL_Z + 0.12 * (y - 0.03);

function shell(x: number, y: number, z: number) {
  const rear = smooth(-0.02, -0.16, z); // 0 jusqu'aux oreilles, 1 au bout de la queue
  const width = HELMET_R.x * (1 - 0.15 * rear) * (1 - 0.05 * smooth(0.04, 0.13, z));
  const height = HELMET_R.y * (1 - 0.2 * rear);
  const lz = z - HELMET_C[2];
  const a = Math.abs((x - HELMET_C[0]) / width);
  const b = Math.abs((y - HELMET_C[1]) / height);
  const c = Math.abs(lz / (lz > 0 ? HELMET_R.front : HELMET_R.back));
  return (Math.pow(Math.pow(a, HELMET_N) + Math.pow(b, HELMET_N) + Math.pow(c, HELMET_N), 1 / HELMET_N) - 1) * HELMET_R.x;
}

/** Hauteur du bord de la coque selon la position d'avant en arrière. */
const RIM = keys([
  [-0.17, -0.034],
  [-0.1, -0.032], // nuque, sous l'occiput
  [-0.045, -0.004],
  [0, 0.018], // au-dessus de l'oreille
  [0.05, 0.037],
  [0.105, 0.05], // au-dessus des sourcils
  [0.15, 0.056],
]);
const rimCut = (y: number, z: number) => RIM(z) + 0.007 * Math.exp(-(((z + 0.006) / 0.032) ** 2)) - y;

/** Point de la coque dans la direction donnée (en fractions des demi-axes) depuis son centre. */
function onHelmet(dx: number, dy: number, dz: number): V3 {
  const dir: V3 = [dx * HELMET_R.x, dy * HELMET_R.y, dz * (dz > 0 ? HELMET_R.front : HELMET_R.back)];
  let lo = 0;
  let hi = 2;
  for (let i = 0; i < 30; i++) {
    const t = (lo + hi) / 2;
    if (shell(HELMET_C[0] + dir[0] * t, HELMET_C[1] + dir[1] * t, HELMET_C[2] + dir[2] * t) < 0) lo = t;
    else hi = t;
  }
  return [HELMET_C[0] + dir[0] * lo, HELMET_C[1] + dir[1] * lo, HELMET_C[2] + dir[2] * lo];
}

/** Ouvertures : segments arrondis creusés dans la coque, plus larges à l'entrée de l'air qu'à sa sortie. */
const VENTS: [V3, V3, number, number][] = [
  [onHelmet(0, 0.36, 1), onHelmet(0, 0.86, 0.72), 0.0125, 0.009], // prise d'air centrale
  [[0.03, 0.04, tailZ(0.04)], [-0.03, 0.04, tailZ(0.04)], 0.0105, 0.0105], // sortie large sur le pan arrière
];
for (const s of [1, -1]) {
  VENTS.push([onHelmet(s * 0.46, 0.34, 0.92), onHelmet(s * 0.42, 0.8, 0.58), 0.0115, 0.0085]); // prises d'air latérales
  VENTS.push([onHelmet(s * 0.34, 1, 0.3), onHelmet(s * 0.3, 1, -0.5), 0.0085, 0.0065]); // canaux du dessus
  VENTS.push([onHelmet(s * 1, 0.42, 0.42), onHelmet(s * 1, 0.5, -0.12), 0.008, 0.006]); // fentes au-dessus des oreilles
}

function vents(x: number, y: number, z: number) {
  let d = Infinity;
  for (const [a, b, ra, rb] of VENTS) d = Math.min(d, capsule(x, y, z, a, b, ra, rb));
  return d;
}

/** Ce que le casque couvre : sa coque, ouvertures comprises (les cheveux ne sortent pas par elles). */
export function helmetCover(x: number, y: number, z: number): number {
  let d = shell(x, y, z);
  d = smax(d, tailZ(y) - z, 0.005); // pan arrière
  return smax(d, rimCut(y, z), 0.006);
}

export const helmet = (x: number, y: number, z: number): number => carve(helmetCover(x, y, z), vents(x, y, z), 0.003);

/** Zone de couleur de la coque : ouvertures et bord sombres, pan arrière et bas de la nuque de la seconde couleur. */
function helmetRegion(x: number, y: number, z: number) {
  if (vents(x, y, z) < 0.0025 || rimCut(y, z) > -0.004) return REGION.liner;
  if (z < -0.098 - 0.55 * (y - 0.02)) return REGION.helmetAlt;
  return REGION.helmet;
}

/* ---------- Casquette (coureur à pied) ---------- */

/**
 * Casquette de course : une calotte souple qui épouse le crâne (6 mm au-dessus), bordée bas, au-dessus des oreilles
 * et sur la nuque, avec une visière incurvée qui avance de 9 cm au-dessus des yeux et un bouton au sommet.
 */
const CAP_RIM = keys([
  [-0.13, -0.004], // nuque
  [-0.06, 0.012],
  [0, 0.03], // au-dessus de l'oreille
  [0.06, 0.042],
  [0.13, 0.046], // front, au-dessus des sourcils
]);
const capRim = (z: number) => CAP_RIM(z);
/** Visière : naissance sur le front, longueur, demi-largeur. */
const BRIM = { z0: 0.07, length: 0.095, halfWidth: 0.082 };
const brimY = (x: number, z: number) => 0.05 - 0.14 * (z - BRIM.z0) - 2.2 * x * x;

function capCrown(x: number, y: number, z: number, f: FaceShape) {
  return smax(modelSdf(f)(x, y, z) - 0.0065, capRim(z) - y, 0.003);
}

function capBrim(x: number, y: number, z: number) {
  const dz = z - BRIM.z0;
  // Contour en demi-ellipse vers l'avant, plaque de 5 mm d'épaisseur qui suit la courbure.
  const outline = (Math.hypot(x / BRIM.halfWidth, Math.max(0, dz) / BRIM.length) - 1) * Math.min(BRIM.halfWidth, BRIM.length);
  const plate = Math.abs(y - brimY(x, z)) - 0.0025;
  return smax(smax(plate, outline, 0.002), BRIM.z0 - 0.025 - z, 0.002);
}

const capButton = (x: number, y: number, z: number) => sphere(x, y, z, [0, 0.132, -0.012], 0.0075);

export function cap(x: number, y: number, z: number, f: FaceShape = M): number {
  return Math.min(smin(capCrown(x, y, z, f), capBrim(x, y, z), 0.004), capButton(x, y, z));
}

/** Calotte de la couleur du casque, visière et bouton de la seconde couleur. */
function capRegion(x: number, y: number, z: number, f: FaceShape) {
  if (capButton(x, y, z) < 0.002) return REGION.helmetAlt;
  if (z > BRIM.z0 - 0.01 && capBrim(x, y, z) < capCrown(x, y, z, f)) return REGION.helmetAlt;
  return REGION.helmet;
}

/* ---------- Assemblage ---------- */

export const toLocal = (F: Frame, px: number, py: number, pz: number): V3 => {
  const dx = (px - F.origin.x) / K;
  const dy = (py - F.origin.y) / K;
  const dz = (pz - F.origin.z) / K;
  return [dx * F.left.x + dy * F.left.y + dz * F.left.z, dx * F.axis.x + dy * F.axis.y + dz * F.axis.z, dx * F.face.x + dy * F.face.y + dz * F.face.z];
};

/** Forme exprimée dans le repère de la tête. */
function localShape(F: Frame, sdf: (x: number, y: number, z: number) => number, region: (x: number, y: number, z: number) => number, skin: Skin): Shape {
  return {
    sdf: (px, py, pz) => K * sdf(...toLocal(F, px, py, pz)),
    regionAt: (p) => region(...toLocal(F, p.x, p.y, p.z)),
    skinAt: () => skin,
  };
}

export const toWorld = (F: Frame, l: V3) => F.origin.clone().addScaledVector(F.left, K * l[0]).addScaledVector(F.axis, K * l[1]).addScaledVector(F.face, K * l[2]);

/** Boîte englobante (monde) d'une boîte du repère local. */
function worldBox(F: Frame, lo: V3, hi: V3) {
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) {
    const p = toWorld(F, [x, y, z]);
    min.min(p);
    max.max(p);
  }
  return { min, max };
}

async function extract(body: Body, F: Frame, lo: V3, hi: V3, h: number, target: number, maxError: number, b: MeshBuilder, skin: (p: Vector3) => Skin, normalWeight = 0, normalStep = h, onePiece = false, paint?: (p: Vector3) => V3) {
  const { min, max } = worldBox(F, lo, hi);
  const dense = polygonize(body, min, max, h);
  // Une seule pièce attendue (la tête) : les îlots détachés, où le signe de la distance se trompe, sont écartés.
  const split = splitRegions(body, dense.positions, onePiece ? largestPiece(dense.indices) : dense.indices);
  const g = new Vector3();
  let normals: { values: Float32Array; weight: number; weights?: number[] } | undefined;
  if (normalWeight > 0) {
    // Avec une peinture, elle suit les normales : la simplification garde des triangles fins là où elle change.
    const stride = paint ? 6 : 3;
    const values = new Float32Array(split.points.length * stride);
    split.points.forEach(({ p }, i) => {
      values.set(body.gradient(p, g, normalStep).toArray(), i * stride);
      if (paint) values.set(paint(p), i * stride + 3);
    });
    const w = normalWeight;
    normals = { values, weight: w, weights: paint ? [w, w, w, PAINT_WEIGHT, PAINT_WEIGHT, PAINT_WEIGHT] : undefined };
  }
  const simple = await simplify(split.points, split.indices, target, maxError, undefined, normals);
  b.addMesh(
    // Normales prises sur le pas de la grille : un pli plus fin que le maillage ne fait pas de stries.
    simple.points.map(({ p, r }) => ({ p, n: body.gradient(p, g, normalStep).clone(), region: r, skin: skin(p), paint: paint?.(p) })),
    simple.indices,
  );
  return simple.indices.length / 3;
}

export interface HeadOptions {
  /** Sans casque, sangles ni lunettes : pour juger le visage. */
  bare?: boolean;
  /** Coureur à pied : une casquette à la place du casque et de ses sangles ; les lunettes restent. */
  cap?: boolean;
  /** Le visage et les cheveux (figure.ts) ; par défaut ceux de l'homme. */
  face?: FaceShape;
}

/* ---------- Queue de cheval ---------- */

/** Nœud de la queue de cheval : sur la nuque, sous l'occiput, sous le bord du casque et de la casquette. */
const PONYTAIL_TIE: V3 = [0, -0.025, -0.075];
const PONYTAIL_STEP = 0.0115;
const PONYTAIL_N = 15;

/** Demi-épaisseur de la queue de cheval, de 0 (le nœud) à 1 (la pointe) : serrée au nœud, gonflée, puis effilée. */
export const ponytailRadius = (u: number) =>
  u < 0.06 ? 0.0105 : 0.0105 + 0.0065 * smooth(0.06, 0.3, u) - 0.014 * smooth(0.3, 1, u) ** 1.2;

/**
 * Ligne médiane de la queue de cheval (repère de la tête) : elle part du nœud vers l'arrière, puis tombe avec la
 * pesanteur (`down`, la verticale exprimée dans le repère de la tête). `clear` (distance à ce qui doit rester libre :
 * tête, cou, dos) l'écarte du corps. Vide pour un visage sans queue de cheval.
 */
export function ponytailLine(f: FaceShape, down: V3, clear?: (p: V3) => number): V3[] {
  if (!f.ponytail) return [];
  const line: V3[] = [PONYTAIL_TIE];
  let p = PONYTAIL_TIE;
  for (let i = 1; i <= PONYTAIL_N; i++) {
    const t = i / PONYTAIL_N;
    const w = smooth(0, 0.6, t);
    let dir = unit([down[0] * (0.35 + w), down[1] * (0.35 + w), -0.9 * (1 - w) + down[2] * (0.35 + w)]);
    const step = (d: V3): V3 => [p[0] + d[0] * PONYTAIL_STEP, p[1] + d[1] * PONYTAIL_STEP, p[2] + d[2] * PONYTAIL_STEP];
    let q = step(dir);
    if (clear) {
      const want = ponytailRadius(t) + 0.002;
      const normal = (at: V3) => {
        const d = clear(at);
        const e = 0.0005;
        return unit([clear([at[0] + e, at[1], at[2]]) - d, clear([at[0], at[1] + e, at[2]]) - d, clear([at[0], at[1], at[2] + e]) - d]);
      };
      // Contre la tête ou le dos, elle glisse sur la surface au lieu de s'y tasser : le pas garde sa longueur.
      if (clear(q) < want) {
        const g = normal(q);
        const into = dir[0] * g[0] + dir[1] * g[1] + dir[2] * g[2];
        if (into < 0) {
          dir = unit([dir[0] - g[0] * into, dir[1] - g[1] * into, dir[2] - g[2] * into]);
          q = step(dir);
        }
      }
      for (let k = 0; k < 8; k++) {
        const d = clear(q);
        if (d >= want) break;
        const g = normal(q);
        q = [q[0] + g[0] * (want - d), q[1] + g[1] * (want - d), q[2] + g[2] * (want - d)];
      }
    }
    q = [0, q[1], q[2]]; // dans l'axe : le corps est symétrique, le bruit du gradient la ferait zigzaguer
    line.push(q);
    p = q;
  }
  return line;
}

function buildPonytail(b: MeshBuilder, F: Frame, headBone: number, f: FaceShape, clear?: (p: Vector3) => number) {
  const world = new Vector3(0, -1, 0);
  const down: V3 = [world.dot(F.left), world.dot(F.axis), world.dot(F.face)];
  const localClear = (l: V3) => {
    const d = headSdf(l[0], l[1], l[2], f);
    return clear ? Math.min(d, clear(toWorld(F, l)) / K) : d;
  };
  const line = ponytailLine(f, down, localClear);
  if (!line.length) return;
  const path = polyline(line.map((l) => toWorld(F, l)), 0.01);
  const from = b.positions.length / 3;
  b.sweep({
    path,
    ds: 0.008,
    radial: 8,
    front: F.left,
    section: (ss, th) => {
      const r = ponytailRadius(ss / path.length) * K;
      return oval(th, r * 0.85, r * 0.85, r * 1.1, r * 1.1, 2);
    },
    region: REGION.hair,
    skin: () => ({ joints: [headBone], weights: [1] }),
    capStart: 'flat',
    capEnd: 'pole',
  });
  // De la couleur de la coupe.
  const paint = paintOf(linearOf(f.hairColour), REGION.hair);
  while (b.paint.length < from * 3) b.paint.push(0);
  for (let i = from; i < b.positions.length / 3; i++) b.paint.push(...paint);
}

/** Distance au cou `neck` (monde), lue dans le repère de la tête `F` et dans ses unités. */
export function neckInHead(F: ReturnType<typeof headFrame>, neck: Tube): (x: number, y: number, z: number) => number {
  const p = new Vector3();
  return (x, y, z) => {
    p.copy(F.origin).addScaledVector(F.left, x * K).addScaledVector(F.axis, y * K).addScaledVector(F.face, z * K);
    return neck.sdf(p.x, p.y, p.z) / K;
  };
}

/**
 * Tête (avec le cou, fondu sous la mâchoire), casque, sangles et lunettes. `neck` est le tube du cou du corps
 * sans le col : la tête porte le cou depuis l'intérieur du buste ; le col du maillot couvre le raccord.
 */
/**
 * `bodyClear` : distance (monde) au corps, que la queue de cheval doit laisser libre.
 */
export async function buildHead(b: MeshBuilder, pose: Pose, neck: Tube, headBone: number, opts: HeadOptions = {}, bodyClear?: (p: Vector3) => number) {
  const F = headFrame(pose);
  const f = opts.face ?? M;
  // Le cou de la tête s'arrête dans le buste, sous le col du maillot.
  const neckBase = neck.spec.points[1]!;
  const neckDir = vec(pose.joints.headBase).sub(neckBase).normalize();
  // Coupé 1 cm au-dessus de la base du cou, toujours sous le col (3,6 cm) : plus bas, le coude du cou vers la poitrine
  // passait dans la tête et y dessinait un pli en travers de la gorge (Tom : « il y a un pli résiduel »).
  const cut = neckBase.clone().addScaledVector(neckDir, 0.01);
  // Le cou entre droit dans le crâne : un coude à la base de la tête ferait sauter la distance d'un tronçon à
  // l'autre, d'où une couture derrière les oreilles.
  const straight = new Tube({ ...neck.spec, points: [neck.spec.points[0]!, neckBase, neckBase.clone().addScaledVector(neckDir, 0.14)] });
  const headSkin: Skin = { joints: [headBone], weights: [1] };
  const headShape = localShape(F, (x, y, z) => skinSdf(x, y, z, f), () => REGION.skin, headSkin);

  const neckShape: Shape = {
    sdf: (x, y, z) => smax(straight.sdf(x, y, z), -((x - cut.x) * neckDir.x + (y - cut.y) * neckDir.y + (z - cut.z) * neckDir.z), 0.003),
    regionAt: () => REGION.skin,
    skinAt: (p) => neck.skinAt(p),
  };
  // Fusion tête-cou : large à la nuque, serrée sous le menton pour garder l'angle entre la gorge et la mâchoire.
  const head = new Body([headShape, neckShape], ([dh, dn], x, y, z) => {
    const lz = ((x - F.origin.x) * F.face.x + (y - F.origin.y) * F.face.y + (z - F.origin.z) * F.face.z) / K;
    return smin(dh!, dn!, 0.024 - 0.016 * smooth(-0.05, 0.015, lz));
  });
  const skinOf = (p: Vector3): Skin => {
    const dh = headShape.sdf(p.x, p.y, p.z);
    const dn = neckShape.sdf(p.x, p.y, p.z);
    return dh <= dn ? headSkin : neck.skinAt(p);
  };
  // Extrait à 1 mm (le bord des paupières, plus fin, sortirait en dents de scie), normales prises à 1,5 mm, puis
  // simplifié : les normales et la peinture gardent les triangles fins sur les lèvres, les paupières et les sourcils.
  const paint = (p: Vector3) => skinPaint(...toLocal(F, p.x, p.y, p.z), f);
  const headTris = await extract(head, F, HEAD_BOX[0], HEAD_BOX[1], 0.001, HEAD_TRIANGLES, 0.002, b, skinOf, HEAD_NORMAL_WEIGHT, 0.0015, true, paint);
  // Sous le casque ou la casquette, les cheveux s'écrasent contre la coiffure au lieu de la traverser.
  const gear = opts.bare ? undefined : opts.cap ? (x: number, y: number, z: number) => cap(x, y, z, f) : helmet;
  buildEyes(b, F, headBone, gazeFor(F), f);
  addPart(b, F, HEADS[f.head].hair, hairPoints(f, gear), headBone);
  addPart(b, F, HEADS[f.head].lash, pointsOf(HEADS[f.head].lash), headBone);
  buildPonytail(b, F, headBone, f, (p) => Math.min(neckShape.sdf(p.x, p.y, p.z), bodyClear ? bodyClear(p) : Infinity));

  if (opts.bare) return { headTris, helmetTris: 0, head };

  if (opts.cap) {
    const capBody = new Body([localShape(F, (x, y, z) => cap(x, y, z, f), (x, y, z) => capRegion(x, y, z, f), headSkin)], ([d]) => d!);
    const capTris = await extract(capBody, F, [-0.12, -0.04, -0.15], [0.12, 0.16, 0.19], 0.002, 5000, 0.0012, b, () => headSkin);
    // Les lunettes passent sous la casquette, comme sous le casque : la visière descend tout près du verre.
    addGlasses(b, F, headBone, (x, y, z) => Math.min(headSdf(x, y, z, f), cap(x, y, z, f)));
    return { headTris, helmetTris: capTris, head };
  }

  const helmetShape = localShape(
    F,
    helmet,
    helmetRegion,
    headSkin,
  );
  const helmetBody = new Body([helmetShape], ([d]) => d!);
  const helmetTris = await extract(helmetBody, F, [-0.12, -0.06, -0.19], [0.12, 0.17, 0.14], 0.002, 6000, 0.0012, b, () => headSkin);

  const strapLines = straps(b, F, head, headBone);
  // Les branches passent sous le bord du casque et par-dessus les sangles.
  const strapClear = overStraps(strapLines, f);
  addGlasses(b, F, headBone, (x, y, z) => Math.min(strapClear(x, y, z), helmet(x, y, z)));
  return { headTris, helmetTris, head };
}

/** Point de la surface de la tête, décalé de `off` vers l'extérieur. */
function onSkin(head: Body, F: Frame, l: V3, off: number): Vector3 {
  const p = head.project(toWorld(F, l), 0.004, 8);
  const g = head.gradient(p, new Vector3());
  return p.addScaledVector(g, off);
}

/** Sangles du casque ; renvoie leurs lignes médianes (repère de la tête), que les branches des lunettes enjambent. */
function straps(b: MeshBuilder, F: Frame, head: Body, headBone: number): V3[][] {
  const skin = () => ({ joints: [headBone], weights: [1] });
  const lines: V3[][] = [];
  for (const s of [1, -1]) {
    const junction = onSkin(head, F, [s * 0.064, -0.045, -0.004], 0.0025);
    const branches = [
      [onSkin(head, F, [s * 0.075, 0.03, 0.035], 0.003), onSkin(head, F, [s * 0.07, -0.01, 0.02], 0.0025), junction],
      [onSkin(head, F, [s * 0.068, 0.012, -0.068], 0.003), onSkin(head, F, [s * 0.066, -0.022, -0.045], 0.0025), junction],
      // Sous la mâchoire, le long de son bord, jusqu'à la boucle sous le menton.
      [junction, ...([[0.046, -0.077, 0.01], [0.03, -0.088, 0.035], [0.013, -0.097, 0.055]] as const).map(([px, py, pz]) => onSkin(head, F, [s * px, py, pz], 0.0025)), onSkin(head, F, [0, -0.1, 0.06], 0.0025)],
    ];
    for (const ctrl of branches) {
      // Points intermédiaires ramenés sur la peau : la sangle épouse les creux (sous la mâchoire).
      const pts: Vector3[] = [ctrl[0]!];
      for (let i = 1; i < ctrl.length; i++)
        for (let k = 1; k <= 6; k++) {
          const q = ctrl[i - 1]!.clone().lerp(ctrl[i]!, k / 6);
          if (k < 6) {
            head.project(q, 0.004, 8);
            q.addScaledVector(head.gradient(q, new Vector3()), 0.0025);
          }
          pts.push(q);
        }
      lines.push(pts.map((p) => toLocal(F, p.x, p.y, p.z)));
      b.sweep({
        path: polyline(pts, 0.004),
        ds: 0.006,
        radial: 6,
        front: F.face,
        // Couchée sur la peau : l'épaisseur suit la normale, la largeur la surface (sans cela, la bande se dressait en lame).
        frontAt: (_s, p) => head.gradient(p, new Vector3()),
        section: (_s, th) => oval(th, STRAP_T * K, STRAP_T * K, STRAP_W * K, STRAP_W * K, 6),
        region: REGION.liner,
        skin,
      });
    }
  }
  return lines;
}

/** Sangle : demi-épaisseur et demi-largeur (repère de la tête) ; sa ligne médiane est à 2,5–3 mm de la peau. */
const STRAP_T = 0.0014;
const STRAP_W = 0.006;

/** Distance d'un point à une ligne brisée. */
function toPolyline(p: V3, line: V3[]) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
    const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]] as const;
    const t = clamp((ab[0] * ap[0] + ab[1] * ap[1] + ab[2] * ap[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1), 0, 1);
    best = Math.min(best, len3(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t));
  }
  return best;
}

/**
 * Ce que les branches des lunettes doivent laisser libre quand le casque est porté : la tête, plus les sangles,
 * vues comme une surépaisseur de la peau le long de leur tracé (3 mm d'écart + 1,4 mm d'épaisseur), qui retombe
 * en douceur au-delà de leurs bords. Les branches passent par-dessus, comme sur un vrai cycliste.
 */
function overStraps(lines: V3[][], f: FaceShape) {
  const lift = 0.003 + STRAP_T + 0.0002;
  return (x: number, y: number, z: number) => {
    const d = headSdf(x, y, z, f);
    if (d > 0.02) return d;
    let near = Infinity;
    for (const line of lines) near = Math.min(near, toPolyline([x, y, z], line));
    return d - lift * smooth(STRAP_W + 0.004, STRAP_W + 0.001, near);
  };
}


/** Les modèles de lunettes fabriqués : tous dans le modèle, la matière n'affiche que celui qu'on porte. */
export const GLASSES_BUILT: GlassesModel[] = ['shield', 'half', 'round'];

/** Lunettes : `clear` est ce qu'elles doivent laisser libre (la tête, et les sangles quand le casque est porté). */
function addGlasses(b: MeshBuilder, F: Frame, headBone: number, clear: (x: number, y: number, z: number) => number) {
  for (const model of GLASSES_BUILT) buildGlasses(b, F, clear, headBone, model);
}
