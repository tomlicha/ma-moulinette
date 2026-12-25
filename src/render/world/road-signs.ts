import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Les panneaux routiers du Québec : la plaque à sa vraie forme, face vers +x (qui arrive), dos en aluminium, et le poteau
 * derrière elle. Le pied est à l'origine. L'ARRÊT est tout en géométrie (le même à Montréal et à Mont-Tremblant) ; la
 * limite de vitesse reçoit son dessin, un par valeur.
 */

const STEEL = 0x9aa1ab;
const BACK = 0xa9b0ba;
const BORDER = 0xf4f2ec;
const RED = 0xc4161c;
const LINE = 0xf2f2ee;

/** Le poteau est entièrement derrière la plaque (`x` < -`PLATE_DEPTH`). */
const PLATE_DEPTH = 0.03;
const POST_R = 0.045;

function paint(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  g.clearGroups();
  const c = new THREE.Color(hex);
  const n = g.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

const post = (height: number) => paint(new THREE.CylinderGeometry(POST_R, POST_R, height, 6).translate(-PLATE_DEPTH - POST_R, height / 2, 0), STEEL);

/** Une forme dessinée de face (x vers la droite, y vers le haut) tournée vers +x. */
const front = (shape: THREE.Shape, x: number, y: number) => new THREE.ShapeGeometry(shape, 4).rotateY(Math.PI / 2).translate(x, y, 0);

const polygon = (points: readonly (readonly [number, number])[]) => new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));

// — ARRÊT —

/** Demi-largeur entre deux côtés opposés de l'octogone, et hauteur de son centre, en m. */
const STOP_HALF = 0.48;
const STOP_Y = 2.3;

function octagon(half: number): THREE.Shape {
  const r = half / Math.cos(Math.PI / 8);
  return polygon(Array.from({ length: 8 }, (_, k) => {
    const a = Math.PI / 8 + (k * Math.PI) / 4;
    return [r * Math.cos(a), r * Math.sin(a)] as const;
  }));
}

/** Les lettres d'ARRÊT, hautes de 1, à traits de `T` : leur largeur, leur contour et leur creux. */
const T = 0.2;
type Glyph = { width: number; outline: [number, number][]; hole?: [number, number][] };
const GLYPHS: Record<'A' | 'R' | 'E' | 'T', Glyph> = {
  A: {
    width: 0.7,
    outline: [[0, 0], [0.23, 1], [0.47, 1], [0.7, 0], [0.49, 0], [0.45, 0.2], [0.25, 0.2], [0.21, 0]],
    hole: [[0.28, 0.37], [0.42, 0.37], [0.35, 0.74]],
  },
  R: {
    width: 0.62,
    outline: [[0, 0], [0, 1], [0.44, 1], [0.6, 0.86], [0.6, 0.57], [0.47, 0.46], [0.62, 0], [0.4, 0], [0.27, 0.42], [T, 0.42], [T, 0]],
    hole: [[T, 0.6], [0.4, 0.6], [0.4, 0.82], [T, 0.82]],
  },
  E: {
    width: 0.52,
    outline: [[0, 0], [0, 1], [0.52, 1], [0.52, 1 - T], [T, 1 - T], [T, 0.6], [0.46, 0.6], [0.46, 0.42], [T, 0.42], [T, T], [0.52, T], [0.52, 0]],
  },
  T: {
    width: 0.6,
    outline: [[0.2, 0], [0.2, 1 - T], [0, 1 - T], [0, 1], [0.6, 1], [0.6, 1 - T], [0.4, 1 - T], [0.4, 0]],
  },
};
const CIRCUMFLEX: [number, number][] = [[0.04, 1.07], [0.18, 1.3], [0.34, 1.3], [0.48, 1.07], [0.34, 1.07], [0.26, 1.18], [0.18, 1.07]];

/** Hauteur des lettres et leur resserrement en largeur : le mot tient sur les trois quarts de la plaque. */
const LETTER_H = 0.3;
const CONDENSED = 0.74;
const GAP = 0.1;

function arret(x: number): THREE.BufferGeometry[] {
  const word = ['A', 'R', 'R', 'E', 'T'] as const;
  const width = word.reduce((w, l) => w + GLYPHS[l].width, GAP * (word.length - 1));
  let left = -width / 2;
  const out: THREE.BufferGeometry[] = [];
  for (const l of word) {
    const { outline, hole, width: w } = GLYPHS[l];
    const place = (points: [number, number][]) => points.map(([px, py]) => [(left + px) * LETTER_H * CONDENSED, (py - 0.5) * LETTER_H] as const);
    const shape = polygon(place(outline));
    if (hole) shape.holes.push(polygon(place(hole)));
    out.push(paint(front(shape, x, STOP_Y), BORDER));
    if (l === 'E') out.push(paint(front(polygon(place(CIRCUMFLEX)), x, STOP_Y), BORDER));
    left += w + GAP;
  }
  return out;
}

export function stopSignGeometry(): THREE.BufferGeometry {
  const plate = new THREE.ExtrudeGeometry(octagon(STOP_HALF), { depth: PLATE_DEPTH, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-PLATE_DEPTH, STOP_Y, 0);
  return mergeGeometries([
    post(STOP_Y),
    paint(plate, BACK),
    paint(front(octagon(STOP_HALF - 0.006), 0.01, STOP_Y), BORDER),
    paint(front(octagon(STOP_HALF - 0.05), 0.02, STOP_Y), RED),
    ...arret(0.03),
  ])!;
}

// — Vitesse —

export const SPEED_W = 0.85;
export const SPEED_H = 1.1;
const SPEED_Y = 2.3;

function rounded(w: number, h: number, r: number): THREE.Shape {
  const x = w / 2;
  const y = h / 2;
  const s = new THREE.Shape();
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r);
  s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y);
  s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r);
  s.quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}

/** La face (à texturer) et le dos avec son poteau (couleurs par sommet). */
export function speedPlateGeometries(): { face: THREE.BufferGeometry; back: THREE.BufferGeometry } {
  const shape = rounded(SPEED_W, SPEED_H, 0.08);
  const face = new THREE.ShapeGeometry(shape, 4);
  const at = face.getAttribute('position');
  const uv = face.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / SPEED_W + 0.5, at.getY(i) / SPEED_H + 0.5);
  face.rotateY(Math.PI / 2).translate(0.001, SPEED_Y, 0);
  const plate = new THREE.ExtrudeGeometry(shape, { depth: PLATE_DEPTH, bevelEnabled: false, curveSegments: 4 }).rotateY(Math.PI / 2).translate(-PLATE_DEPTH, SPEED_Y, 0);
  return { face, back: mergeGeometries([post(SPEED_Y), paint(plate, BACK)])! };
}

const FONT = '"Barlow Condensed", "Arial Narrow", "Roboto Condensed", "Segoe UI", system-ui, sans-serif';

/** Le dessin d'une limite : le chiffre en grand, « MAXIMUM » dessous, liseré noir. Sans document (tests) : blanc uni. */
export function speedFaceMaterial(kmh: number): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ color: LINE, roughness: 0.7 });
  if (typeof document === 'undefined') return mat;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = Math.round((256 * SPEED_H) / SPEED_W);
  const { width: w, height: h } = canvas;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fbfaf6';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.roundRect(12, 12, w - 24, h - 24, 18);
  ctx.stroke();
  ctx.fillStyle = '#111111';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 ${h * 0.55}px ${FONT}`;
  ctx.fillText(String(kmh), w / 2, h * 0.6, w - 52);
  ctx.font = `700 ${h * 0.18}px ${FONT}`;
  ctx.fillText('MAXIMUM', w / 2, h * 0.83, w - 48);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  mat.map = tex;
  mat.color.set(0xffffff);
  return mat;
}

// — Ligne d'arrêt —

/** Largeur de la bande le long de la route, en m. */
const STOP_LINE_M = 0.4;

/** La bande blanche peinte devant un arrêt, longue de `length` le long de z, à plat, centrée sur l'origine. */
export function stopLineGeometry(length: number): THREE.BufferGeometry {
  return paint(new THREE.PlaneGeometry(STOP_LINE_M, length).rotateX(-Math.PI / 2), LINE);
}
