import * as THREE from 'three/webgpu';
import type { Steps } from '../../shared/util/background';
import { fbm, smoothstep, valueNoise } from '../core/noise';
import { FAR_COLOR } from './far-relief';
import { CHAIN_ECO, mountainTone } from './mountain-tone';
import { forestCover } from './vegetation';
import { FAR_MARGIN_M, type WorldLayout } from './world-layout';

/** Profondeur de la chaîne, du pied aux derniers sommets, en m. */
const MOUNTAIN_DEPTH_M = 3200;

/**
 * Rayon du pied des montagnes dans la direction `a` (rad), depuis le centre du réseau : un rectangle arrondi qui suit
 * la boîte du réseau à `FAR_MARGIN_M` près. Un cercle laisserait les montagnes deux fois plus loin sur les petits côtés.
 */
export function horizonRadius(layout: WorldLayout, a: number): number {
  const b = layout.home;
  const hx = (b.maxX - b.minX) / 2 + FAR_MARGIN_M + 150;
  const hz = (b.maxZ - b.minZ) / 2 + FAR_MARGIN_M + 150;
  return Math.pow(Math.pow(Math.abs(Math.cos(a)) / hx, 4) + Math.pow(Math.abs(Math.sin(a)) / hz, 4), -0.25);
}

/**
 * La chaîne de montagnes inventée autour du réseau, en deux plans : des contreforts boisés, puis des sommets découpés et
 * enneigés. Elle ferme l'horizon que le relief proche (qui retombe à plat à `FAR_MARGIN_M` des routes) laisserait plat.
 */
export function* buildInventedMountainsSteps(layout: WorldLayout, segments: number, material: THREE.Material): Steps<THREE.Mesh> {
  const { x: cx, z: cz } = layout.center;
  const rings = 26;
  const count = segments * (rings + 1);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  /** Hauteur avant l'effacement devant une région réelle : elle donne l'étage de végétation. */
  const heights = new Float32Array(count);
  const bump = (t: number, a: number, b: number) => (t <= a || t >= b ? 0 : Math.pow(Math.sin((Math.PI * (t - a)) / (b - a)), 1.4));
  for (let i = 0; i < segments; i++) {
    if (i % 8 === 7) yield;
    const a = (i / segments) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const r0 = horizonRadius(layout, a);
    // Grands massifs (basse fréquence) découpés en sommets et en cols (haute fréquence, en crêtes).
    const massif = 620 + 900 * smoothstep(-0.5, 0.4, fbm(ca * 2.2 + 7, sa * 2.2 + 3, 4));
    const crest = 0.55 + 0.65 * Math.pow(1 - Math.abs(fbm(ca * 9 + 2, sa * 9 + 5, 2)), 2);
    const peak = massif * crest;
    const foot = 230 + 190 * (0.5 + 0.5 * fbm(ca * 5 + 1, sa * 5 + 9, 3));
    // La ligne de crête n'est pas un cercle : elle avance et recule d'un massif à l'autre.
    const crestAt = 0.26 + 0.1 * fbm(ca * 3 + 11, sa * 3 + 4, 2);
    for (let j = 0; j <= rings; j++) {
      const t = j / rings;
      const r = r0 + MOUNTAIN_DEPTH_M * t;
      const x = cx + r * ca;
      const z = cz + r * sa;
      const detail = 0.82 + 0.36 * fbm(x * 0.004, z * 0.004, 3);
      const h = (foot * bump(t, -0.05, 0.46) + peak * bump(t, crestAt, 1)) * detail;
      const v = i * (rings + 1) + j;
      heights[v] = h + 45 * valueNoise(x * 0.004, z * 0.004);
      pos[v * 3] = x;
      // Elle s'efface devant la montagne mesurée d'une région réelle, qui prend sa place.
      pos[v * 3 + 1] = h * (1 - layout.realWeight(x, z)) - 2;
      pos[v * 3 + 2] = z;
    }
  }
  yield;
  const idx: number[] = [];
  for (let i = 0; i < segments; i++) {
    const i2 = (i + 1) % segments;
    for (let j = 0; j < rings; j++) {
      const a = i * (rings + 1) + j;
      const b = i2 * (rings + 1) + j;
      idx.push(a, b, a + 1, b, b + 1, a + 1); // normales vers le haut
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  yield;
  const normal = g.getAttribute('normal');
  const c = new THREE.Color();
  for (let v = 0; v < count; v++) {
    if (v % (8 * (rings + 1)) === 0) yield;
    const x = pos[v * 3]!;
    const z = pos[v * 3 + 2]!;
    mountainTone({ x, z, eco: heights[v]! * CHAIN_ECO, ny: normal.getY(v), woods: forestCover(x, z), wild: 1, fall: 0 }, c);
    col.set([c.r, c.g, c.b], v * 3);
  }
  g.setAttribute(FAR_COLOR, new THREE.BufferAttribute(col, 3));
  yield;
  const m = new THREE.Mesh(g, material);
  m.receiveShadow = false;
  m.frustumCulled = false;
  return m;
}
