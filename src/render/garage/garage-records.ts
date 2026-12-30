import * as THREE from 'three/webgpu';
import { OBJECTS } from '../../domain/garage/layout';
import { SHOWCASE_FRAME } from '../../domain/garage/showcase';
import { box, mat, paintedPlane } from './garage-parts';

/**
 * L'étage du Hall of fame, en haut de la vitrine (docs/design/accueil-garage.md) : les deux maillots des records, le podium
 * et sa coupe, sa plaque. Posé sur la tablette de la caisse (garage-room.ts) ; rien n'y bouge.
 */

const RED_VELVET = 0x8e1b2e;
const WOOD = 0xa0805a;
const GOLD = 0xf6b91f;
const INK = 0x5a3320;
const POLKA_RED = 0xd0102a;
const GREEN = 0x12a84f;

/** Le contour d'un maillot de 22 de haut, col en V, centré sur l'origine. */
const JERSEY = [[-5, 11], [-2.5, 9], [2.5, 9], [5, 11], [11.5, 7], [8.8, 1.2], [6, 2.6], [6, -11], [-6, -11], [-6, 2.6], [-8.8, 1.2], [-11.5, 7]] as const;
const DOTS = [[-7.5, 6], [7.5, 6], [-3, 6], [3, 6], [0, 2.5], [-3.4, -1], [3.4, -1], [0, -4.5], [-3.4, -8], [3.4, -8]] as const;

function flat(geometry: THREE.BufferGeometry, color: number, x: number, y: number, z: number, parent: THREE.Object3D): void {
  const m = new THREE.Mesh(geometry, mat(color));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true; // comme les volumes du décor : réunis avec eux
  parent.add(m);
}

/** Un maillot plat de hauteur `h` : blanc à pois rouges (les montées) ou vert à bande blanche (les sprints). */
function jersey(h: number, polka: boolean, x: number, y: number, z: number, parent: THREE.Object3D): void {
  const k = h / 22;
  const depth = 0.012;
  const shape = new THREE.Shape(JERSEY.map(([px, py]) => new THREE.Vector2(px * k, py * k)));
  flat(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), polka ? 0xfbfaf6 : GREEN, x, y, z, parent);
  const front = z + depth + 0.0015;
  if (polka) for (const [px, py] of DOTS) flat(new THREE.CircleGeometry(1.45 * k, 10), POLKA_RED, x + px * k, y + py * k, front, parent);
  else box(8 * k, 1.1 * k, 0.003, 0xf4f1ea, x, y + 1.5 * k, front, parent);
  box(3.6 * k, 0.8 * k, 0.004, polka ? POLKA_RED : 0x0b6b32, x, y + 8.6 * k, front, parent);
}

/** La coupe, pied, vasque et anses, de hauteur `h`, debout en (x, y). */
function cup(h: number, x: number, y: number, z: number, parent: THREE.Object3D): void {
  const gold = new THREE.MeshStandardMaterial({ color: GOLD, emissive: 0x2a1c08, roughness: 0.35, metalness: 0.25, flatShading: true });
  const profile = [[0, 0], [0.26, 0], [0.22, 0.08], [0.06, 0.16], [0.05, 0.4], [0.12, 0.44], [0.27, 0.6], [0.3, 0.98], [0.34, 1], [0.26, 1], [0, 0.82]] as const;
  const add = (geometry: THREE.BufferGeometry, px: number, py: number) => {
    const m = new THREE.Mesh(geometry, gold);
    m.position.set(px, py, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  add(new THREE.LatheGeometry(profile.map(([r, v]) => new THREE.Vector2(r * h, v * h)), 14), x, y);
  for (const s of [-1, 1]) add(new THREE.TorusGeometry(h * 0.15, h * 0.035, 5, 10, Math.PI), x + s * h * 0.29, y + h * 0.76).rotation.z = (-s * Math.PI) / 2;
}

/** Le chiffre d'une marche, en bâtonnets, de hauteur `h` : lisible sans image à peindre. */
function digit(n: 1 | 2 | 3, h: number, x: number, y: number, z: number, parent: THREE.Object3D): void {
  const [w, t] = [h * 0.55, h * 0.17];
  const bar = (bw: number, bh: number, dx: number, dy: number) => box(bw, bh, 0.003, INK, x + dx, y + dy, z, parent);
  if (n === 1) return void bar(t, h, 0, 0);
  for (const dy of [h / 2 - t / 2, 0, -h / 2 + t / 2]) bar(w, t, 0, dy);
  bar(t, h / 2, w / 2 - t / 2, h / 4);
  bar(t, h / 2, (n === 2 ? -1 : 1) * (w / 2 - t / 2), -h / 4);
}

/** Le podium 2 · 1 · 3, de largeur `w`, posé en `y` ; rend la hauteur de sa plus haute marche. */
function podium(w: number, d: number, x: number, y: number, z: number, parent: THREE.Object3D): number {
  const s = w / 3;
  const steps = [
    { n: 2, h: s * 0.62, top: 0xc7d0da },
    { n: 1, h: s * 0.95, top: GOLD },
    { n: 3, h: s * 0.42, top: 0xc9762f },
  ] as const;
  steps.forEach(({ n, h, top }, i) => {
    const cx = x + (i - 1) * s;
    box(s * 0.96, h, d, WOOD, cx, y + h / 2, z, parent);
    box(s * 0.96, s * 0.09, d + 0.006, top, cx, y + h - s * 0.045, z, parent);
    box(s * 0.5, h * 0.62, 0.003, 0xf7ecd4, cx, y + h * 0.42, z + d / 2 + 0.0015, parent);
    digit(n, h * 0.45, cx, y + h * 0.42, z + d / 2 + 0.004, parent);
  });
  return steps[1].h;
}

export function recordsTier(plaque: HTMLCanvasElement): THREE.Group {
  const tier = new THREE.Group();
  const { min, max } = OBJECTS.records;
  const [x0, x1] = [min[0] + SHOWCASE_FRAME, max[0] - SHOWCASE_FRAME];
  const [floor, ceiling] = [min[1], max[1] - SHOWCASE_FRAME];
  const [cx, mid] = [(x0 + x1) / 2, (floor + ceiling) / 2];
  box(x1 - x0, ceiling - floor, 0.008, RED_VELVET, cx, mid, min[2] + 0.016, tier);
  const height = ceiling - floor - 0.05;
  jersey(height, true, x0 + 0.175, mid - 0.004, min[2] + 0.04, tier);
  jersey(height, false, x1 - 0.175, mid - 0.004, min[2] + 0.04, tier);
  // Accrochée au plafond de la caisse, devant les maillots sans les toucher.
  paintedPlane(0.42, 0.087, plaque, tier).mesh.position.set(cx, ceiling - 0.087 / 2, max[2] - 0.04);
  const front = max[2] - 0.08;
  const top = podium(0.34, 0.09, cx, floor, front, tier);
  cup(0.11, cx, floor + top, front, tier);
  return tier;
}
