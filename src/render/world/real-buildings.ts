import * as THREE from 'three/webgpu';
import { BUILDING_FIELDS, TREMBLANT_BUILDINGS } from '../../domain/course/courses/tremblant-buildings-data';
import { TREMBLANT_REGION } from '../../domain/course/courses/tremblant';
import { regionToWorld } from '../../domain/course/network';
import type { Steps } from '../../shared/util/background';
import { CoarseGround } from './coarse-ground';
import type { WorldLayout } from './world-layout';

/**
 * Les maisons et les commerces au bord des routes de Mont-Tremblant, à leur vraie place et à leur vraie taille (relevés
 * dans OpenStreetMap, tools/routes/tremblant-buildings.mjs) : des murs de bardage clair, un toit de tôle à deux pans,
 * rouge, vert, gris ou bleu comme dans les Laurentides, ou plat pour les grands commerces.
 */

/** Débord du toit sur les murs, de chaque côté, en m. */
const EAVES_M = 0.5;
/** Hauteur d'un toit à deux pans, en fraction de la largeur sous le faîte, bornée, en m. */
const ROOF_PITCH = 0.38;
const ROOF_MIN_M = 1.4;
const ROOF_MAX_M = 5;
/** Les murs descendent sous le sol le plus bas de l'emprise (un terrain en pente), en m. */
const FOOTING_M = 0.5;

/** Bardages : blanc, crème, gris perle, jaune paille, bleu pâle, bois. */
const WALLS = [0xf1efe8, 0xe9dfc8, 0xd9dcdc, 0xe8d9a8, 0xc9d6df, 0xb08a62];
/** Toits de tôle : rouge, vert, gris foncé, bleu, tôle claire, brun (l'ordre des codes du fichier de données). */
const ROOFS = [0xa8382b, 0x3f7a4c, 0x59606a, 0x3d5f86, 0xa4aab0, 0x6e4b33];
/** Toit non relevé : tiré au hasard du lieu, plus souvent gris ou rouge. */
const ROOF_DRAW = [0, 0, 1, 2, 2, 2, 3, 4];

/** Hasard reproductible tiré de la position. */
function hash(x: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** Toit à deux pans unité : faîte le long de x, de -0,5 à 0,5 ; pignons en x = ±0,5 ; hauteur 1. */
function gableGeometry(): THREE.BufferGeometry {
  const p = [
    // pans
    -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 1, 0, -0.5, 0, -0.5, 0.5, 1, 0, -0.5, 1, 0,
    -0.5, 0, 0.5, -0.5, 1, 0, 0.5, 1, 0, -0.5, 0, 0.5, 0.5, 1, 0, 0.5, 0, 0.5,
    // pignons
    -0.5, 0, -0.5, -0.5, 1, 0, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 1, 0,
  ];
  // Chaque triangle repris à rebours : faces tournées vers l'extérieur.
  const out: number[] = [];
  for (let t = 0; t < p.length; t += 9) out.push(...p.slice(t, t + 3), ...p.slice(t + 6, t + 9), ...p.slice(t + 3, t + 6));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}

export interface PlacedBuilding {
  x: number;
  z: number;
  /** Largeur le long de `angle`, profondeur en travers, en m. */
  w: number;
  d: number;
  /** Direction de la largeur dans le monde, en radians (`atan2(dz, dx)`). */
  angle: number;
  wallM: number;
  roof: number;
  flat: boolean;
}

/** Les bâtiments relevés, posés dans le monde (tournés comme la région). */
export function placedBuildings(): PlacedBuilding[] {
  const out: PlacedBuilding[] = [];
  const b = TREMBLANT_BUILDINGS;
  for (let i = 0; i + BUILDING_FIELDS <= b.length; i += BUILDING_FIELDS) {
    const [x, z] = regionToWorld(TREMBLANT_REGION, b[i]!, b[i + 1]!);
    const a = (b[i + 4]! * Math.PI) / 180;
    const [ux, uz] = regionToWorld(TREMBLANT_REGION, b[i]! + Math.cos(a), b[i + 1]! + Math.sin(a));
    out.push({ x, z, w: b[i + 2]!, d: b[i + 3]!, angle: Math.atan2(uz - z, ux - x), wallM: b[i + 5]!, roof: b[i + 6]!, flat: b[i + 7] === 1 });
  }
  return out;
}

/** Les bâtiments, par étapes. `clearings` : les emprises déjà prises (on n'y bâtit pas) ; reçoit celle de chaque bâtiment. */
export function* buildRealBuildings(layout: WorldLayout, clearings: { x: number; z: number; r: number }[]): Steps<THREE.Group> {
  const group = new THREE.Group();
  if (!layout.network.edges.has('tremblant-station')) return group;
  const taken = [...clearings];
  const list = placedBuildings().filter((b) => {
    const r = Math.hypot(b.w, b.d) / 2;
    return !taken.some((c) => Math.hypot(c.x - b.x, c.z - b.z) < c.r + r * 0.6);
  });
  const mat = () => new THREE.MeshStandardNodeMaterial({ roughness: 0.85 });
  const lot = (geo: THREE.BufferGeometry, count: number) => {
    const m = new THREE.InstancedMesh(geo, mat(), Math.max(1, count));
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.count = 0;
    return m;
  };
  const walls = lot(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), list.length);
  const gables = lot(gableGeometry(), list.length);
  const slabs = lot(new THREE.BoxGeometry(1, 0.5, 1).translate(0, 0.25, 0), list.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const coarse = new CoarseGround(layout);
  for (const [k, b] of list.entries()) {
    if (k % 60 === 0) yield;
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    // Sous le plus bas des deux sols : le relief exact, et le maillage grossier qui le remplace au loin.
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([u, v]) => {
      const x = b.x + (u! * b.w * c) / 2 - (v! * b.d * s) / 2;
      const z = b.z + (u! * b.w * s) / 2 + (v! * b.d * c) / 2;
      return [layout.groundY(x, z), coarse.heightAt(x, z)];
    });
    const base = Math.min(...corners) - FOOTING_M;
    const top = layout.groundY(b.x, b.z) + b.wallM;
    const r = hash(b.x, b.z);
    dummy.position.set(b.x, base, b.z);
    dummy.rotation.set(0, -b.angle, 0);
    dummy.scale.set(b.w, top - base, b.d);
    dummy.updateMatrix();
    walls.setMatrixAt(walls.count, dummy.matrix);
    walls.setColorAt(walls.count++, color.setHex(b.flat ? WALLS[2 + Math.floor(r * 2)]! : WALLS[Math.floor(r * WALLS.length)]!));
    const roofHex = ROOFS[b.roof >= 0 ? b.roof : ROOF_DRAW[Math.floor(hash(b.z, b.x) * ROOF_DRAW.length)]!]!;
    if (b.flat) {
      dummy.position.set(b.x, top, b.z);
      dummy.scale.set(b.w + 0.4, 1, b.d + 0.4);
      dummy.updateMatrix();
      slabs.setMatrixAt(slabs.count, dummy.matrix);
      slabs.setColorAt(slabs.count++, color.setHex(0x6d7177));
    } else {
      // Le faîte le long du grand côté.
      const along = b.w >= b.d;
      const span = along ? b.d : b.w;
      dummy.position.set(b.x, top, b.z);
      dummy.rotation.set(0, -b.angle + (along ? 0 : Math.PI / 2), 0);
      dummy.scale.set((along ? b.w : b.d) + 2 * EAVES_M, Math.min(ROOF_MAX_M, Math.max(ROOF_MIN_M, span * ROOF_PITCH)), span + 2 * EAVES_M);
      dummy.updateMatrix();
      gables.setMatrixAt(gables.count, dummy.matrix);
      gables.setColorAt(gables.count++, color.setHex(roofHex));
    }
    clearings.push({ x: b.x, z: b.z, r: Math.hypot(b.w, b.d) / 2 + 1.5 });
  }
  for (const m of [walls, gables, slabs]) if (m.count) group.add(m);
  return group;
}
