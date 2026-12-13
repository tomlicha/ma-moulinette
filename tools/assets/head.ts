/**
 * Tête, cheveux, casque, sangles et lunettes.
 *
 * La tête est une surface implicite, comme le corps, mais extraite finement (0,9 mm) : crâne, masses du visage,
 * mâchoire, menton, pommettes, arcades, nez, lèvres et oreilles sont des volumes fondus. Les proportions sont
 * celles d'un adulte : 23 cm du menton au sommet, les yeux à mi-hauteur, les oreilles entre la ligne des yeux et
 * le bas du nez.
 *
 * Le nez n'est pas un assemblage de boules : c'est un coin à arête arrondie (le dos du nez), qui s'élargit vers
 * la base, coupé dessous par le plan de la columelle ; la pointe, les ailes et les narines s'y ajoutent. Les
 * lèvres suivent l'arcade dentaire, à section ovale, et ont leur propre zone de couleur.
 *
 * Repère local de la tête : origine au niveau des conduits auditifs, x vers la gauche, y vers le haut de la tête,
 * z vers le visage. Toutes les cotes ci-dessous sont dans ce repère, en mètres.
 */
import { Vector3 } from 'three';
import { REGION } from '../../src/render/core/asset-contract.ts';
import type { Pose } from '../../src/render/riders/rider-pose.ts';
import { keys, MeshBuilder, oval, polyline, smooth, type Skin } from './mesh.ts';
import { Body, polygonize, simplify, smax, smin, splitRegions, Tube, type Shape } from './sdf.ts';
import { buildGlasses, type GlassesModel } from './glasses.ts';
import { FIGURE, type FaceShape } from './figure.ts';

/** Le visage d'origine : celui que prennent les fonctions quand on ne leur en donne pas. */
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

function ellipsoid(x: number, y: number, z: number, c: V3, r: V3) {
  const lx = x - c[0];
  const ly = y - c[1];
  const lz = z - c[2];
  const k0 = len3(lx / r[0], ly / r[1], lz / r[2]);
  const k1 = len3(lx / (r[0] * r[0]), ly / (r[1] * r[1]), lz / (r[2] * r[2]));
  return k1 > 1e-12 ? (k0 * (k0 - 1)) / k1 : -Math.min(...r);
}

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

/** Distance signée à un plan passant par `p`, de normale unitaire `n` (positive du côté de `n`). */
const plane = (x: number, y: number, z: number, p: V3, n: V3) => (x - p[0]) * n[0] + (y - p[1]) * n[1] + (z - p[2]) * n[2];

/** Valeur absolue adoucie : nulle en 0, arête arrondie sur environ `r`. */
const sabs = (v: number, r: number) => Math.sqrt(v * v + r * r) - r;

/**
 * |x| arrondi sur l'axe du visage : les volumes symétriques se rejoignent au milieu sans cassure de pente (une
 * valeur absolue franche y dessinerait une couture verticale, du front au menton).
 */
const mid = (x: number, r = 0.004) => {
  const a = Math.abs(x);
  return a < r ? (a * a) / (2 * r) + r / 2 : a;
};

/** Soustraction adoucie : creuse `b` dans `a`. */
const carve = (a: number, b: number, k: number) => smax(a, -b, k);

const unit = (v: V3): V3 => {
  const l = len3(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};

/* ---------- Mâchoire ---------- */

/** Bord inférieur de la mandibule : de l'angle de la mâchoire (gonion) au bas du menton. */
const GONION: V3 = [0, -0.071, -0.006];
const MENTON: V3 = [0, -0.108, 0.07];
const JAW_PLANE = unit([0, -(MENTON[2] - GONION[2]), MENTON[1] - GONION[1]]);

/* ---------- Nez ---------- */

const RADIX: V3 = [0, 0.017, 0.0905]; // racine du nez, entre les yeux
const TIP: V3 = [0, -0.027, 0.1205]; // pointe
const SUBNASALE: V3 = [0, -0.043, 0.1005]; // base de la columelle, au-dessus de la lèvre
const DORSUM = unit([0, TIP[1] - RADIX[1], TIP[2] - RADIX[2]]);
const DORSUM_LEN = len3(0, TIP[1] - RADIX[1], TIP[2] - RADIX[2]);
const DORSUM_OUT: V3 = [0, DORSUM[2], -DORSUM[1]]; // normale au dos du nez, vers l'avant et le haut
const COLUMELLA_OUT = unit([0, SUBNASALE[2] - TIP[2], -(SUBNASALE[1] - TIP[1])]); // sous le nez, vers le bas et l'avant

/**
 * Nez : un coin dont l'arête (le dos) va de la racine à la pointe. Ses flancs s'écartent avec la profondeur,
 * plus raides en haut (os propres du nez) qu'en bas ; l'arête s'arrondit vers la pointe. Coupé dessous par le
 * plan de la columelle, et arrêté à la racine.
 */
function noseWedge(x: number, y: number, z: number) {
  const py = y - RADIX[1];
  const pz = z - RADIX[2];
  const along = py * DORSUM[1] + pz * DORSUM[2];
  const t = clamp(along / DORSUM_LEN, 0, 1.2);
  // Profondeur sous le dos (négative dans le nez), avec une très légère bosse osseuse au tiers supérieur.
  const w = py * DORSUM_OUT[1] + pz * DORSUM_OUT[2] - 0.0012 * Math.sin(Math.PI * clamp(t / 0.75, 0, 1)) ** 2;
  const slope = 2.9 - 1.1 * smooth(0.35, 1, t); // pente des flancs : |x| par mètre de profondeur
  const ridge = 0.0022 + 0.005 * smooth(0.55, 1.05, t); // arrondi de l'arête, plus large à la pointe
  const sides = (w + slope * sabs(x, ridge)) / Math.sqrt(1 + slope * slope);
  // Dessous du nez : remonte vers les côtés (jusqu'aux ailes) au lieu d'être un plan.
  const under = plane(x, y, z, TIP, COLUMELLA_OUT) + 12 * x * x;
  const width = Math.abs(x) - (0.0068 + 0.0055 * smooth(0.2, 1, t) + 0.0012 * smooth(0.75, 1, t));
  // Arrêté juste au-dessus de la racine : sinon l'arête filerait droit dans le front.
  const top = -along - 0.003;
  return smax(smax(smax(smax(sides, under, 0.0075), 0.079 - z, 0.006), width, 0.005), top, 0.006);
}

function nose(x: number, y: number, z: number) {
  // Pointe : un volume allongé dans l'axe du nez, largement fondu : elle donne du relief sans faire de boule.
  let d = smin(noseWedge(x, y, z), ellipsoid(x, y, z, [0, -0.0278, 0.1122], [0.0078, 0.0076, 0.0082]), 0.009);
  // Columelle : une arête étroite sous le nez, de la pointe à la lèvre, entre les narines.
  d = smin(d, capsule(x, y, z, [0, -0.0345, 0.1125], [0, -0.0418, 0.1012], 0.0026, 0.0031), 0.003);
  return d;
}

/** Ailes du nez : posées sur la joue, avec un sillon net autour. */
const alae = (ax: number, y: number, z: number) => ellipsoid(ax, y, z, [0.0116, -0.0362, 0.0972], [0.0059, 0.0066, 0.0096]);

/* ---------- Lèvres ---------- */

const MOUTH_HALF = 0.0245;

/**
 * Lèvres : comme l'oreille, quelques volumes lisses fondus entre eux. La lèvre supérieure a un tubercule au centre
 * et deux ailes qui suivent l'arcade vers les coins ; l'inférieure, deux lobes charnus et deux coins plus fins.
 */
function lips(x: number, y: number, z: number) {
  if (Math.abs(x) > MOUTH_HALF + 0.01 || y > -0.045 || y < -0.09 || z < 0.06) return 1;
  const ax = mid(x);
  // Les lèvres dépassent du museau (≈ 98 mm au milieu) : la supérieure de 3 mm, l'inférieure de 2 mm.
  let up = ellipsoid(x, y, z, [0, -0.0606, 0.0955], [0.0095, 0.0052, 0.006]);
  up = smin(up, ellipsoid(ax, y, z, [0.0125, -0.0624, 0.0912], [0.0108, 0.0044, 0.0052]), 0.004);
  let low = ellipsoid(ax, y, z, [0.0062, -0.0706, 0.0932], [0.0105, 0.0056, 0.0064]);
  low = smin(low, ellipsoid(ax, y, z, [0.0158, -0.0678, 0.0885], [0.0092, 0.0042, 0.0048]), 0.004);
  return Math.min(up, low);
}

/** Ligne de contact des lèvres (milieu du sillon), `u` de 0 (centre) à 1 (coin). */
const mouthY = (u: number) => -0.0655 + 0.0008 * u * u;
const gauss = (v: number, w: number) => Math.exp(-((v / w) ** 2));

/** Repère des narines : en long vers l'arrière et l'extérieur, en large dans le plan du dessous, en profondeur dans le nez. */
const NOSTRIL_DEPTH: V3 = [0, -COLUMELLA_OUT[1], -COLUMELLA_OUT[2]];
const UNDER_BACK = unit([0, SUBNASALE[1] - TIP[1], SUBNASALE[2] - TIP[2]]);
const NOSTRIL_LONG = unit([0.62, 0.78 * UNDER_BACK[1], 0.78 * UNDER_BACK[2]]);
const NOSTRIL_WIDE: V3 = (() => {
  const [a, b] = [NOSTRIL_LONG, NOSTRIL_DEPTH];
  return unit([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
})();
/** Point du dessous du nez, à la fraction `f` de la pointe vers la base de la columelle, à `x` du milieu. */
const underAt = (x: number, f: number): V3 => [x, TIP[1] + (SUBNASALE[1] - TIP[1]) * f + 0.0004, TIP[2] + (SUBNASALE[2] - TIP[2]) * f];

/**
 * Narines : deux ouvertures en goutte sous le nez, de part et d'autre de la columelle : fines près de la pointe,
 * plus larges vers l'aile, en biais vers l'arrière et l'extérieur, comme sur un vrai nez vu de dessous.
 */
function nostrils(ax: number, y: number, z: number) {
  // Repère de la narine : `l` en long, `q` en large, `p` en profondeur (aplatie : 2,4 mm de creux au plus).
  const c = underAt(0.0064, 0.68);
  const dx = ax - c[0];
  const dy = y - c[1];
  const dz = z - c[2];
  const l = dx * NOSTRIL_LONG[0] + dy * NOSTRIL_LONG[1] + dz * NOSTRIL_LONG[2];
  const q = dx * NOSTRIL_WIDE[0] + dy * NOSTRIL_WIDE[1] + dz * NOSTRIL_WIDE[2];
  const p = (dx * NOSTRIL_DEPTH[0] + dy * NOSTRIL_DEPTH[1] + dz * NOSTRIL_DEPTH[2]) * 0.9;
  // Une goutte d'un seul tenant : fine vers la pointe (l < 0), ronde vers l'aile.
  return capsule(l, q, p, [-0.0038, 0, 0], [0.0024, 0, 0], 0.001, 0.0021);
}

/**
 * Reliefs doux de la bouche, ajoutés à la distance (positif : creux). Ce sont des déplacements doux de
 * la surface, pas des entailles : ils se dessinent sans arête, quelle que soit la finesse du maillage.
 */
function relief(ax: number, y: number, _z: number) {
  let r = 0;
  const u = ax / MOUTH_HALF;
  if (y < -0.04 && y > -0.095) {
    const inMouth = smooth(1.12, 0.92, u);
    // Sillon entre les lèvres, plus marqué au centre, qui se perd dans les commissures.
    r += 0.0013 * gauss(y - mouthY(Math.min(u, 1)), 0.0014) * inMouth * (1 - 0.35 * u * u);
    // Commissures : un petit creux au coin, prolongé vers le bas.
    r += 0.0008 * gauss(ax - MOUTH_HALF * 1.02, 0.003) * gauss(y - mouthY(1) + 0.0008, 0.003);
    // Philtrum : gouttière centrale, du nez à la lèvre.
    const ph = smooth(-0.0605, -0.0575, y) * smooth(-0.0425, -0.0465, y);
    r += 0.0004 * gauss(ax, 0.0035) * ph;
    // Pli sous la lèvre inférieure (sillon mentonnier), entre la lèvre et le coussinet du menton.
    r += 0.0012 * gauss(y + 0.0802, 0.0032) * smooth(0.95, 0.45, u);
  }
  return r;
}

/* ---------- Sourcils ---------- */

/** Distance (dans le plan du front) au sourcil : épais et bas côté nez, arqué aux deux tiers, effilé vers la tempe. */
function browLine(ax: number, f: FaceShape = M) {
  const t = (ax - 0.0125) / 0.042;
  const tc = clamp(t, 0, 1);
  const yc = 0.0254 + (0.0056 + f.browLift) * Math.sin((Math.min(1, tc / 0.68) * Math.PI) / 2) - 0.0048 * smooth(0.68, 1, tc) ** 1.5;
  // Demi-épaisseur : 3 mm côté nez, 1 mm à la queue ; les deux bouts s'arrondissent au lieu d'être coupés net.
  const ends = Math.sqrt(clamp(t / 0.08, 0, 1) * clamp((1 - t) / 0.06, 0, 1));
  const half = (0.003 * (1 - tc) + 0.0011 * tc) * ends * f.browWeight;
  const beyond = (Math.max(0, -t) + Math.max(0, t - 1)) * 0.042;
  return { tc, yc, half, ends, beyond };
}

function brow(ax: number, y: number, f: FaceShape = M) {
  const { yc, half, beyond } = browLine(ax, f);
  // Hors des extrémités seulement : dedans, `beyond` vaut 0 et ne doit pas masquer la distance négative.
  return beyond > 0 ? Math.max(Math.abs(y - yc) - half, beyond) : Math.abs(y - yc) - half;
}

/**
 * Relief du sourcil (hauteur ajoutée à la peau) : les poils font un léger bourrelet sur le tracé de couleur,
 * 0,8 mm côté nez, moitié moins à la queue, qui se perd 2 mm au-delà du bord du sourcil.
 */
export function browRelief(ax: number, y: number, f: FaceShape = M) {
  const { tc, yc, half, ends, beyond } = browLine(ax, f);
  if (beyond > 0) return 0;
  return 0.0008 * (1 - 0.5 * tc) * ends * smooth(half + 0.002, 0, Math.abs(y - yc));
}

/* ---------- Yeux ---------- */

/** Globe oculaire, au ras du plan de l'arcade et de la pommette (pas plus saillant). */
export const EYE_C: V3 = [0.0315, 0.0112, 0.0845];
const EYE_R = 0.012;
/** Paupières : une coque à peine plus grande que le globe. */
const LID_R = 0.0133;
/** Rayons angulaires (autour du regard) de la pupille et de l'iris : 4,8 et 11,5 mm de diamètre sur un globe de 24 mm. */
const PUPIL_A = 0.2;
const IRIS_A = 0.5;

/** Direction du regard (repère de la tête), selon la pose : droit devant, un peu vers le bas (la route à quelques mètres). */
export function gazeFor(F: Frame): V3 {
  const look = new Vector3(0, -0.12, 1).normalize();
  return unit([0, look.dot(F.axis), look.dot(F.face)]);
}

/**
 * Globes des yeux, construits à part en vraies sphères : la pupille et l'iris sont des anneaux exacts autour du
 * regard (sur la surface extraite à 1,5 mm, ils sortaient en polygones et le bord des paupières en dents de scie).
 * Seule la calotte avant est utile : le reste est caché dans l'orbite.
 */
export function buildEyes(b: MeshBuilder, F: Frame, headBone: number, gaze: V3) {
  const g = new Vector3(...gaze).normalize();
  const u = new Vector3(1, 0, 0).addScaledVector(g, -g.x).normalize();
  const v = new Vector3().crossVectors(g, u);
  // Anneaux : un anneau dédoublé à chaque limite de couleur (même place, deux zones), pour un bord net.
  const rings: [number, number][] = [
    [0.1, REGION.pupil],
    [PUPIL_A, REGION.pupil],
    [PUPIL_A, REGION.iris],
    [0.35, REGION.iris],
    [IRIS_A, REGION.iris],
    [IRIS_A, REGION.eyeWhite],
    [0.75, REGION.eyeWhite],
    [1.0, REGION.eyeWhite],
    [1.3, REGION.eyeWhite],
    [1.65, REGION.eyeWhite],
  ];
  const SEG = 40;
  const skin = { joints: [headBone], weights: [1] };
  const worldDir = (d: Vector3) => F.left.clone().multiplyScalar(d.x).addScaledVector(F.axis, d.y).addScaledVector(F.face, d.z).normalize();
  for (const s of [1, -1]) {
    const c = new Vector3(s * EYE_C[0], EYE_C[1], EYE_C[2]);
    const verts: { p: Vector3; n: Vector3; region: number; skin: typeof skin }[] = [];
    const at = (a: number, th: number, region: number) => {
      const d = u.clone().multiplyScalar(Math.sin(a) * Math.cos(th)).addScaledVector(v, Math.sin(a) * Math.sin(th)).addScaledVector(g, Math.cos(a));
      const l = c.clone().addScaledVector(d, EYE_R);
      return verts.push({ p: toWorld(F, [l.x, l.y, l.z]), n: worldDir(d), region, skin }) - 1;
    };
    const idx: number[] = [];
    const tri = (a: number, b2: number, c2: number) => {
      // Sens direct vu de l'extérieur, quel que soit le côté.
      const [pa, pb, pc] = [verts[a]!.p, verts[b2]!.p, verts[c2]!.p];
      const n = new Vector3().subVectors(pb, pa).cross(new Vector3().subVectors(pc, pa));
      if (n.dot(verts[a]!.n) < 0) idx.push(a, c2, b2);
      else idx.push(a, b2, c2);
    };
    const pole = at(0, 0, REGION.pupil);
    let prev: number[] = [];
    rings.forEach(([a, region], k) => {
      const ring = Array.from({ length: SEG }, (_, j) => at(a, (j / SEG) * Math.PI * 2, region));
      if (k === 0) for (let j = 0; j < SEG; j++) tri(pole, ring[j]!, ring[(j + 1) % SEG]!);
      // Pas de bande entre deux anneaux confondus : l'anneau dédoublé reprend la suite.
      else if (a !== rings[k - 1]![0]) for (let j = 0; j < SEG; j++) {
        const j1 = (j + 1) % SEG;
        tri(prev[j]!, ring[j]!, ring[j1]!);
        tri(prev[j]!, ring[j1]!, prev[j1]!);
      }
      prev = ring;
    });
    b.addMesh(verts, idx);
  }
}

/** Bords des paupières à l'abscisse `ax` : `t` de -1 (coin intérieur) à 1 (coin extérieur), bord haut et bord bas. */
function lidLines(ax: number) {
  const half = 0.0118;
  const t = (ax - EYE_C[0]) / half;
  const tc = clamp(t, -1, 1);
  const tilt = 0.0008 * tc;
  const up = EYE_C[1] + tilt + 0.0052 * Math.pow(1 - tc * tc, 0.75) * (1 - 0.15 * tc);
  const lo = EYE_C[1] + tilt - 0.0033 * Math.pow(1 - tc * tc, 0.9);
  return { half, t, up, lo };
}

/** Bord de la paupière supérieure (hauteur) à l'abscisse `ax`. */
export const upperLid = (ax: number) => lidLines(ax).up;

/**
 * Ligne des cils, le long du bord de la paupière supérieure : un trait sombre (la couleur des sourcils), plus épais
 * au milieu et vers le coin extérieur, effilé au coin intérieur. C'est lui qui dessine le regard sur le portrait,
 * et il borde net la paupière, que la surface extraite à 1,5 mm ne peut pas tracer plus finement.
 */
export function buildLashes(b: MeshBuilder, F: Frame, headBone: number, f: FaceShape = M) {
  const skin = () => ({ joints: [headBone], weights: [1] });
  const N = 24;
  for (const s of [1, -1]) {
    const pts: Vector3[] = [];
    const radii: number[] = [];
    for (let i = 0; i <= N; i++) {
      const t = -1 + (2 * i) / N;
      const half = 0.0118;
      const { up } = lidLines(EYE_C[0] + t * half);
      const ax = EYE_C[0] + t * half;
      // Rayon : 0,2 mm au coin intérieur, 0,6 mm au milieu, 0,45 mm au coin extérieur.
      const r = (t < 0 ? 0.0002 + 0.0004 * Math.sqrt(1 - t * t) : 0.00045 + 0.00015 * (1 - t * t)) * f.lashWeight;
      // Devant du bord de la paupière, juste au-dessus de la ligne.
      let z = 0.12;
      while (z > EYE_C[2] && skinSdf(ax, up + 0.0004, z, f) > 0) z -= 0.00005;
      const c = new Vector3(ax, up + 0.0001, z - 0.0001);
      // Hors du globe, avec sa propre épaisseur.
      const e = new Vector3(...EYE_C);
      const off = c.clone().sub(e);
      if (off.length() < EYE_R + r + 0.0001) c.copy(e).addScaledVector(off.normalize(), EYE_R + r + 0.0001);
      pts.push(toWorld(F, [s * c.x, c.y, c.z]));
      radii.push(r);
    }
    const path = polyline(pts, 0.001);
    const radiusAt = (ss: number) => {
      const k = Math.min(N, Math.max(0, (ss / path.length) * N));
      const i = Math.min(N - 1, Math.floor(k));
      return radii[i]! + (radii[i + 1]! - radii[i]!) * (k - i);
    };
    b.sweep({
      path,
      ds: path.length / N,
      radial: 6,
      front: F.face,
      section: (ss, th) => {
        const r = radiusAt(ss) * K;
        return oval(th, r * 1.3, r * 1.3, r, r, 2);
      },
      region: REGION.hair,
      skin,
    });
  }
}

/** Ouverture des paupières, vue de face : une amande, coin extérieur un peu plus haut (négatif dedans). */
function eyeAperture(ax: number, y: number) {
  const { half, up, lo } = lidLines(ax);
  return Math.max(y - up, lo - y, Math.abs(ax - EYE_C[0]) - half);
}

/**
 * Pli de la paupière supérieure (positif : creux), 3 mm au-dessus du bord au milieu, qui rejoint les coins.
 * Un déplacement doux de 0,4 mm, comme les reliefs de la bouche : il se dessine sans arête.
 */
function lidCrease(ax: number, y: number, z: number) {
  const { t, up } = lidLines(ax);
  if (Math.abs(t) > 1.3) return 0;
  const creaseY = up + 0.0032 * (1 - 0.35 * t * t);
  return 0.0004 * gauss(y - creaseY, 0.0011) * smooth(1.3, 0.7, Math.abs(t)) * smooth(EYE_C[2] - 0.006, EYE_C[2], z);
}

/* ---------- Visage ---------- */

/**
 * Crâne : 14,8 cm de large aux oreilles. Vu de dessus, l'avant est plus carré qu'une ellipse (front large, tempes
 * droites) ; il ne se resserre (jusqu'à 13,8 cm) qu'au niveau des yeux, pas sur le front. Vu de face, le sommet est
 * large et plat plutôt qu'en œuf.
 */
function cranium(x: number, y: number, z: number) {
  const sx = 1 + 0.072 * smooth(0, 0.05, z) * (1 - smooth(0.018, 0.045, y));
  const ly = (y - 0.032) / 0.094;
  // Vu de face, le haut du crâne reste large au lieu de monter en dôme : la largeur seule est gonflée vers le
  // sommet (jusqu'à 18 %), le profil (en x = 0) ne change pas.
  const lx = (Math.abs(x * sx) / 0.074) * (1 - 0.18 * smooth(0.25, 0.85, ly));
  const lz = (z + 0.008) / 0.101;
  const n = 2 + 0.7 * smooth(0, 0.5, lz); // super-ellipse vers l'avant ; ellipse aux oreilles et derrière
  const h = Math.pow(Math.pow(lx, n) + Math.pow(Math.abs(lz), n), 1 / n);
  return (Math.hypot(h, ly) - 1) * 0.074;
}

/** Crâne et visage, sans lèvres ni nez : peu de volumes, de larges fusions, des plans calmes. */
function faceBase(x: number, y: number, z: number, f: FaceShape): number {
  const ax = mid(x, 0.012); // grandes masses : axe arrondi large
  let d = cranium(x, y, z); // crâne
  d = smin(d, ellipsoid(x, y, z, [0, -0.026, 0.034], f.mass), 0.045); // masse du visage
  // Mâchoire : une masse coupée le long du bord de la mandibule, de l'angle au menton.
  let jaw = ellipsoid(x, y, z, [0, -0.062, 0.027], f.jaw);
  jaw = smin(jaw, ellipsoid(ax, y, z, f.jawAngle.c, f.jawAngle.r), 0.016); // angles, marqués
  jaw = smax(jaw, plane(x, y, z, GONION, JAW_PLANE), 0.01);
  d = smin(d, jaw, 0.028);
  d = smin(d, ellipsoid(x, y, z, f.chin.c, f.chin.r), 0.018); // menton
  d = smin(d, ellipsoid(x, y, z, [0, -0.06, 0.052], [0.033, 0.036, 0.0375]), 0.026); // museau (arcade dentaire)
  d = smin(d, ellipsoid(ax, y, z, [0.035, -0.036, 0.042], [0.021, 0.03, 0.034]), 0.03); // joues pleines, sans creux sous la pommette
  d = smin(d, ellipsoid(ax, y, z, [0.043, -0.002, 0.056], [0.017, 0.014, 0.025]), 0.04); // pommettes
  d = smin(d, capsule(ax, y, z, f.brow.a, f.brow.b, f.brow.ra, f.brow.rb), 0.036); // arcades sourcilières, d'un seul tenant
  // Yeux : les paupières sont une coque autour du globe, fondue dans le visage, ouverte en amande ; le globe
  // affleure dans l'ouverture, juste en retrait du bord des paupières.
  d = smin(d, sphere(ax, y, z, EYE_C, LID_R), 0.008);
  d = carve(d, Math.max(eyeAperture(ax, y), EYE_C[2] - z), 0.0022); // bord des paupières arrondi : la grille de 1,5 mm le suit sans dents
  // Fond de l'orbite, 1 mm derrière le globe (construit à part, voir `buildEyes`) : caché derrière lui.
  return Math.min(d, sphere(ax, y, z, EYE_C, EYE_R - 0.001));
}

type Sdf = (x: number, y: number, z: number) => number;

/** Une forme agrandie (`s` > 1) ou réduite autour de `c`, sur les axes y et z seulement si `yz`. À l'échelle 1, la forme même. */
function scaled(fn: Sdf, c: V3, s: number, yz = false): Sdf {
  if (s === 1) return fn;
  const sx = yz ? 1 : s;
  return (x, y, z) => s * fn(c[0] + (x - c[0]) / sx, c[1] + (y - c[1]) / s, c[2] + (z - c[2]) / s);
}

const noses = new WeakMap<FaceShape, { nose: Sdf; alae: Sdf; nostrils: Sdf }>();
/** Le nez du visage : dos, pointe, ailes et narines, réduits ensemble autour de la racine. */
function noseOf(f: FaceShape) {
  let n = noses.get(f);
  if (!n) noses.set(f, (n = { nose: scaled(nose, RADIX, f.nose), alae: scaled(alae, RADIX, f.nose), nostrils: scaled(nostrils, RADIX, f.nose) }));
  return n;
}

/** Centre de la bouche, autour duquel les lèvres s'épaississent. */
const MOUTH_C: V3 = [0, -0.0655, 0.094];
const lipShapes = new WeakMap<FaceShape, Sdf>();
function lipsOf(f: FaceShape): Sdf {
  let l = lipShapes.get(f);
  if (!l) lipShapes.set(f, (l = scaled(lips, MOUTH_C, f.lips, true)));
  return l;
}

/** Visage complet. */
export function face(x: number, y: number, z: number, f: FaceShape = M): number {
  const ax = mid(x);
  const n = noseOf(f);
  let d = faceBase(x, y, z, f);
  d = smin(d, lipsOf(f)(x, y, z), 0.0065);
  d = smin(d, ellipsoid(x, y, z, [0, -0.0905, 0.0855], [0.014, 0.009, 0.0085]), 0.006); // coussinet du menton, sous le pli
  d = smin(d, n.nose(x, y, z), 0.012);
  d = smin(d, n.alae(ax, y, z), 0.0045); // pli de l'aile : la fusion, plus serrée que celle du nez
  d = carve(d, n.nostrils(ax, y, z), 0.0026); // bord adouci : une ouverture, pas un trou percé
  if (z > 0.07) d += relief(ax, y, z);
  if (y > 0.008 && y < 0.03) d += lidCrease(Math.abs(x), y, z);
  if (z > 0.05 && y > 0.012 && y < 0.04) d -= browRelief(Math.abs(x), y, f) * smooth(0.05, 0.075, z);
  return smin(d, ear(ax, y, z), 0.008);
}

/* ---------- Oreilles ---------- */

export const EAR_C: V3 = [0.071, -0.004, -0.011];
const EAR_FLARE = 0.24; // le bord arrière s'écarte du crâne

/**
 * Oreille : un pavillon mince (repère u vers l'avant, v vers le haut, w vers l'extérieur), bordé de l'hélix,
 * avec l'anthélix à l'intérieur, la conque creusée sur une masse qui la relie au crâne, le tragus devant, et le lobe.
 */
export function ear(ax: number, y: number, z: number) {
  const dx = ax - EAR_C[0];
  const dz = z - EAR_C[2];
  const v = y - EAR_C[1];
  const sa = Math.sin(EAR_FLARE);
  const ca = Math.cos(EAR_FLARE);
  const u = -dx * sa + dz * ca + 0.2 * v; // le haut de l'oreille part un peu en arrière
  const w = dx * ca + dz * sa;
  if (Math.abs(u) > 0.04 || Math.abs(v) > 0.05 || Math.abs(w) > 0.03) return 1;
  // Contour : ovale plus large en haut qu'au lobe.
  const ru = 0.0145 * (0.74 + 0.26 * smooth(-0.026, 0.004, v));
  const rv = 0.0275;
  const cu = u + 0.004;
  const k = Math.hypot(cu / ru, v / rv);
  const edge = (k - 1) * Math.min(ru, rv); // distance (approchée) au contour, négative dedans
  let d = smax(edge, Math.abs(w) - 0.0022, 0.0012); // pavillon
  // Hélix : bourrelet le long du contour, sauf devant en bas, où il plonge dans la conque.
  const helixOn = 1 - smooth(-0.004, 0.006, cu) * smooth(0.012, 0.002, v);
  const rh = 0.0024 * helixOn + 0.0006;
  d = smin(d, Math.hypot(edge + rh, w - 0.0008) - rh, 0.0015);
  // Anthélix : crête intérieure, parallèle à l'hélix, sur l'arrière et le haut.
  const antiOn = smooth(0.004, -0.004, cu) * smooth(-0.02, -0.012, v) * smooth(0.026, 0.016, v);
  if (antiOn > 0.01) d = smin(d, Math.hypot(edge + 0.0088, w - 0.0002) - 0.0018 * antiOn, 0.0025);
  // Masse de la conque, reliée au crâne, puis la conque creusée dedans.
  d = smin(d, ellipsoid(u, v, w, [0.003, -0.006, -0.004], [0.011, 0.012, 0.0065]), 0.004);
  d = carve(d, ellipsoid(u, v, w, [0.0015, -0.006, 0.0052], [0.0066, 0.0078, 0.0058]), 0.003);
  d = smin(d, ellipsoid(u, v, w, [0.0105, -0.007, 0.0012], [0.0032, 0.0048, 0.0028]), 0.002); // tragus
  d = smin(d, ellipsoid(u, v, w, [-0.0045, -0.0155, 0.0016], [0.0032, 0.0028, 0.0024]), 0.002); // antitragus
  d = smin(d, ellipsoid(u, v, w, [-0.0035, -0.0225, 0.0002], [0.0075, 0.0068, 0.0032]), 0.003); // lobe
  return d;
}

/** Ligne des cheveux (figure.ts) : droite sur le front, pattes devant les oreilles, contour au-dessus, nuque derrière. */
const hairlines = new WeakMap<FaceShape, (a: number) => number>();
function hairline(x: number, z: number, f: FaceShape = M) {
  let line = hairlines.get(f);
  if (!line) hairlines.set(f, (line = keys(f.hairline)));
  return line(Math.abs(Math.atan2(x, z))); // 0 devant, π derrière
}

/** Cheveux : une coque mince et lisse sur le crâne, qui s'amincit jusqu'à la lisière (tracée en couleur). */
function hair(x: number, y: number, z: number, f: FaceShape = M): number {
  const above = y - hairline(x, z, f);
  const thickness = f.hair * smooth(0, 0.045, above);
  return cranium(x, y, z) - thickness;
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

export function helmet(x: number, y: number, z: number): number {
  let d = shell(x, y, z);
  d = smax(d, tailZ(y) - z, 0.005); // pan arrière
  d = smax(d, rimCut(y, z), 0.006);
  return carve(d, vents(x, y, z), 0.003);
}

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

function capCrown(x: number, y: number, z: number) {
  return smax(cranium(x, y, z) - 0.0065, capRim(z) - y, 0.003);
}

function capBrim(x: number, y: number, z: number) {
  const dz = z - BRIM.z0;
  // Contour en demi-ellipse vers l'avant, plaque de 5 mm d'épaisseur qui suit la courbure.
  const outline = (Math.hypot(x / BRIM.halfWidth, Math.max(0, dz) / BRIM.length) - 1) * Math.min(BRIM.halfWidth, BRIM.length);
  const plate = Math.abs(y - brimY(x, z)) - 0.0025;
  return smax(smax(plate, outline, 0.002), BRIM.z0 - 0.025 - z, 0.002);
}

const capButton = (x: number, y: number, z: number) => sphere(x, y, z, [0, 0.132, -0.012], 0.0075);

export function cap(x: number, y: number, z: number): number {
  return Math.min(smin(capCrown(x, y, z), capBrim(x, y, z), 0.004), capButton(x, y, z));
}

/** Calotte de la couleur du casque, visière et bouton de la seconde couleur. */
function capRegion(x: number, y: number, z: number) {
  if (capButton(x, y, z) < 0.002) return REGION.helmetAlt;
  if (z > BRIM.z0 - 0.01 && capBrim(x, y, z) < capCrown(x, y, z)) return REGION.helmetAlt;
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

async function extract(body: Body, F: Frame, lo: V3, hi: V3, h: number, target: number, maxError: number, b: MeshBuilder, skin: (p: Vector3) => Skin, normalWeight = 0, normalStep = h) {
  const { min, max } = worldBox(F, lo, hi);
  const dense = polygonize(body, min, max, h);
  const split = splitRegions(body, dense.positions, dense.indices);
  const g = new Vector3();
  let normals: { values: Float32Array; weight: number } | undefined;
  if (normalWeight > 0) {
    const values = new Float32Array(split.points.length * 3);
    split.points.forEach(({ p }, i) => values.set(body.gradient(p, g, normalStep).toArray(), i * 3));
    normals = { values, weight: normalWeight };
  }
  const simple = await simplify(split.points, split.indices, target, maxError, undefined, normals);
  b.addMesh(
    // Normales prises sur le pas de la grille : un pli plus fin que le maillage ne fait pas de stries.
    simple.points.map(({ p, r }) => ({ p, n: body.gradient(p, g, normalStep).clone(), region: r, skin: skin(p) })),
    simple.indices,
  );
  return simple.indices.length / 3;
}

/** Zone de couleur d'un point de la tête. */
function headRegion(x: number, y: number, z: number, f: FaceShape = M) {
  if (y > hairline(x, z, f) && z < 0.085) return REGION.hair;
  const ax = Math.abs(x);
  if (z > 0.06 && brow(ax, y, f) < 0) return REGION.hair;
  if (z > 0.095 && y < -0.03 && y > -0.046 && ax < 0.012 && noseOf(f).nostrils(ax, y, z) < 0.0002) return REGION.hair; // fond des narines, dans l'ombre
  return REGION.skin;
}

export interface HeadOptions {
  /** Sans casque, sangles ni lunettes : pour juger le visage. */
  bare?: boolean;
  /** Coureur à pied : une casquette à la place du casque et de ses sangles ; les lunettes restent. */
  cap?: boolean;
  /** Le visage et les cheveux (figure.ts) ; par défaut ceux d'origine. */
  face?: FaceShape;
}

/* ---------- Queue de cheval ---------- */

/** Nœud de la queue de cheval : sur la nuque, sous l'occiput, sous le bord du casque et de la casquette. */
const PONYTAIL_TIE: V3 = [0, -0.04, -0.082];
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
  const headSkin: Skin = { joints: [headBone], weights: [1] };
  const headShape = localShape(F, (x, y, z) => skinSdf(x, y, z, f), (x, y, z) => headRegion(x, y, z, f), headSkin);

  // Le cou de la tête s'arrête dans le buste, sous le col du maillot.
  const neckBase = neck.spec.points[1]!;
  const neckDir = vec(pose.joints.headBase).sub(neckBase).normalize();
  const cut = neckBase.clone().addScaledVector(neckDir, -0.015);
  // Le cou entre droit dans le crâne : un coude à la base de la tête ferait sauter la distance d'un tronçon à
  // l'autre, d'où une couture derrière les oreilles.
  const straight = new Tube({ ...neck.spec, points: [neck.spec.points[0]!, neckBase, neckBase.clone().addScaledVector(neckDir, 0.14)] });
  const neckShape: Shape = {
    sdf: (x, y, z) => smax(straight.sdf(x, y, z), -((x - cut.x) * neckDir.x + (y - cut.y) * neckDir.y + (z - cut.z) * neckDir.z), 0.003),
    regionAt: () => REGION.skin,
    skinAt: (p) => neck.skinAt(p),
  };
  // Fusion tête-cou : large à la nuque, serrée sous le menton pour garder l'angle entre la gorge et la mâchoire.
  const head = new Body([headShape, neckShape], ([dh, dn], x, y, z) => {
    const lz = ((x - F.origin.x) * F.face.x + (y - F.origin.y) * F.face.y + (z - F.origin.z) * F.face.z) / K;
    return smin(dh!, dn!, 0.03 - 0.021 * smooth(-0.025, 0.035, lz));
  });
  const skinOf = (p: Vector3): Skin => {
    const dh = headShape.sdf(p.x, p.y, p.z);
    const dn = neckShape.sdf(p.x, p.y, p.z);
    return dh <= dn ? headSkin : neck.skinAt(p);
  };
  // Visage extrait à 1 mm (le bord des paupières, plus fin, sortait en dents de scie à 1,5 mm), normales prises à
  // 1,5 mm (un pli plus fin ne fait pas de stries), puis ramené à 12 000 triangles.
  // Les normales guident la simplification : les triangles restent fins sur les lèvres et les paupières, sans
  // facettes sous la lumière, et grossissent sur le crâne caché par le casque.
  const headTris = await extract(head, F, [-0.11, -0.19, -0.15], [0.11, 0.15, 0.15], 0.001, 12000, 0.002, b, skinOf, HEAD_NORMAL_WEIGHT, 0.0015);
  buildEyes(b, F, headBone, gazeFor(F));
  buildLashes(b, F, headBone, f);
  buildPonytail(b, F, headBone, f, (p) => Math.min(neckShape.sdf(p.x, p.y, p.z), bodyClear ? bodyClear(p) : Infinity));

  if (opts.bare) return { headTris, helmetTris: 0, head };

  if (opts.cap) {
    const capBody = new Body([localShape(F, cap, capRegion, headSkin)], ([d]) => d!);
    const capTris = await extract(capBody, F, [-0.12, -0.04, -0.15], [0.12, 0.16, 0.19], 0.002, 5000, 0.0012, b, () => headSkin);
    addGlasses(b, F, headBone, (x, y, z) => headSdf(x, y, z, f));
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


/** Peau et cheveux, sans les globes des yeux (construits à part) : la surface extraite de la tête. */
export const skinSdf = (x: number, y: number, z: number, f: FaceShape = M) => smin(face(x, y, z, f), hair(x, y, z, f), 0.003);

/** Tête pleine, globes compris : ce que les lunettes doivent laisser libre. */
export const headSdf = (x: number, y: number, z: number, f: FaceShape = M) => Math.min(skinSdf(x, y, z, f), sphere(Math.abs(x), y, z, EYE_C, EYE_R));

/** Les modèles de lunettes fabriqués : tous dans le modèle, la matière n'affiche que celui qu'on porte. */
export const GLASSES_BUILT: GlassesModel[] = ['shield', 'half', 'round'];

/** Lunettes : `clear` est ce qu'elles doivent laisser libre (la tête, et les sangles quand le casque est porté). */
function addGlasses(b: MeshBuilder, F: Frame, headBone: number, clear: (x: number, y: number, z: number) => number) {
  for (const model of GLASSES_BUILT) buildGlasses(b, F, clear, headBone, model);
}
