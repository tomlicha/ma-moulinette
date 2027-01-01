import { decimalMark } from '../../shared/i18n/tr';
import * as THREE from 'three/webgpu';
import { steepness, type Steepness, type SteepnessTone } from '../../domain/course/steepness';

/**
 * Le panneau de pente planté au pied d'une côte : une stèle à tête ronde de la couleur de sa difficulté, avec un à
 * trois chevrons, la pente moyenne en gros et la longueur dans un cartouche blanc. Elle se lit des deux côtés, en
 * passant et sur un écran de téléphone.
 */

/** Largeur, hauteur et épaisseur de la stèle, et hauteur de son bas au-dessus de la route, en m. */
export const STELE_W = 1.5;
export const STELE_H = 3.4;
const DEPTH = 0.12;
export const STELE_BASE_M = 0.45;
/** Le pied descend sous la route : le bas-côté est parfois plus bas qu'elle. */
const FOOT_M = 0.5;
/** Arrondi des coins du bas, en m. */
const CORNER_M = 0.14;
/** Finesse de la planche, en pixels par mètre. */
const PX_PER_M = 256;

export const STELE_COLORS: Record<SteepnessTone, string> = {
  gentle: '#1fae6e',
  steady: '#f0a017',
  steep: '#ee6a2c',
  wall: '#d93a45',
};
const INK = '#151b26';
const FAMILY = '"Barlow Condensed", "Arial Narrow", "Segoe UI", system-ui, sans-serif';

export function gradeSignText(gradePct: number, lengthM: number): { pct: string; length: string } {
  return { pct: String(Math.round(Math.abs(gradePct))), length: `${decimalMark((lengthM / 1000).toFixed(1))} km` };
}

/** Le contour de la stèle, centré : tête en demi-cercle, coins du bas arrondis. */
function outline(): THREE.Shape {
  const x = STELE_W / 2;
  const y = STELE_H / 2;
  const s = new THREE.Shape();
  s.moveTo(-x, y - x);
  s.lineTo(-x, -y + CORNER_M);
  s.quadraticCurveTo(-x, -y, -x + CORNER_M, -y);
  s.lineTo(x - CORNER_M, -y);
  s.quadraticCurveTo(x, -y, x, -y + CORNER_M);
  s.lineTo(x, y - x);
  s.absarc(0, y - x, x, 0, Math.PI, false);
  return s;
}

/** La face, dessinée sur toute la planche ; la découpe est celle de la géométrie. */
function draw(ctx: CanvasRenderingContext2D, level: Steepness, text: ReturnType<typeof gradeSignText>) {
  const { width: w, height: h } = ctx.canvas;
  ctx.fillStyle = STELE_COLORS[level.tone];
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = w * 0.067;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const rise = w * 0.058;
  for (let i = 0; i < level.chevrons; i++) {
    const y = h * 0.19 + (i - (level.chevrons - 1) / 2) * w * 0.14;
    ctx.beginPath();
    ctx.moveTo(w * 0.32, y + rise);
    ctx.lineTo(w / 2, y - rise);
    ctx.lineTo(w * 0.68, y + rise);
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const write = (s: string, at: number, size: number, ink: string, max: number) => {
    ctx.fillStyle = ink;
    ctx.font = `700 ${h * size}px ${FAMILY}`;
    ctx.fillText(s, w / 2, h * at, w * max);
  };
  write(text.pct, 0.58, 0.33, '#ffffff', 0.88);
  write('%', 0.7, 0.13, '#ffffff', 0.5);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(w * 0.06, h * 0.755, w * 0.88, h * 0.2, w * 0.07);
  ctx.fill();
  write(text.length, 0.9, 0.13, INK, 0.8);
}

/** `undefined` hors navigateur (tests). Redessinée quand la police est là, si elle arrive après le décor. */
function faceTexture(level: Steepness, text: ReturnType<typeof gradeSignText>): THREE.CanvasTexture | undefined {
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(STELE_W * PX_PER_M);
  canvas.height = Math.round(STELE_H * PX_PER_M);
  const ctx = canvas.getContext('2d')!;
  draw(ctx, level, text);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  void document.fonts?.load(`700 40px ${FAMILY}`).then(() => {
    draw(ctx, level, text);
    tex.needsUpdate = true;
  });
  return tex;
}

/** La face à plat, à la découpe de la stèle, ses coordonnées de texture étalées sur toute la planche. */
function faceGeometry(shape: THREE.Shape): THREE.BufferGeometry {
  const geo = new THREE.ShapeGeometry(shape, 24);
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / STELE_W + 0.5, pos.getY(i) / STELE_H + 0.5);
  return geo;
}

/** La stèle et son pied, l'origine au niveau de la route ; ses faces regardent le long de ±z. */
export function gradeSign(gradePct: number, lengthM: number, pole: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const level = steepness(gradePct);
  const shape = outline();
  const tex = faceTexture(level, gradeSignText(gradePct, lengthM));
  // Sans éclairage : les couleurs gardent leur sens à contre-jour comme au soleil.
  const face = new THREE.MeshBasicNodeMaterial(tex ? { map: tex } : { color: STELE_COLORS[level.tone] });
  const edge = new THREE.MeshStandardNodeMaterial({ color: STELE_COLORS[level.tone], roughness: 0.7 });
  const hidden = new THREE.MeshBasicNodeMaterial({ visible: false });

  const footHeight = STELE_BASE_M + FOOT_M + 0.1;
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, footHeight, 8).translate(0, footHeight / 2 - FOOT_M, 0), pole);
  // La tranche seule : les deux bouts de l'extrusion sont fermés par les faces.
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: DEPTH, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, -DEPTH / 2), [hidden, edge]);
  const flat = faceGeometry(shape);
  const front = new THREE.Mesh(flat, face);
  front.position.z = DEPTH / 2;
  const back = new THREE.Mesh(flat, face);
  back.position.z = -DEPTH / 2;
  back.rotation.y = Math.PI;
  for (const m of [body, front, back]) m.position.y = STELE_BASE_M + STELE_H / 2;
  foot.castShadow = true;
  front.castShadow = true;
  g.add(foot, body, front, back);
  return g;
}
