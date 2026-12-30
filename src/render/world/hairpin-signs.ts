import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { findHairpins } from '../../domain/course/hairpins';
import { merge } from '../core/geometry-utils';
import { PALETTE } from '../core/palette';
import { ROAD_HALF, sideOf, type WorldLayout } from './world-layout';

/** Panneau : largeur et hauteur, en m ; bas du panneau au-dessus du sol. */
const SIGN_W = 1.3;
const SIGN_H = 1.3;
const SIGN_BASE_M = 1.1;
/** Écart du poteau au bord de la chaussée, en m. */
const SIGN_GAP_M = 1.3;
/** Une case de la planche des panneaux, en pixels ; huit cases par rangée. */
const CELL_PX = 256;
const PER_ROW = 8;
const SIGN_BLUE = '#1D4E8F';

export interface HairpinSign {
  number: number;
  /** Altitude réelle du sommet du virage, en m. */
  altitude: number;
  /** Pied du poteau (au sol, à l'image) et direction vers laquelle le panneau regarde (la chaussée). */
  x: number;
  y: number;
  z: number;
  facing: number;
}

/**
 * Les panneaux des virages des routes aux épingles numérotées (`numberedHairpins` : les 21 virages de l'Alpe d'Huez),
 * repérées sur le tracé et numérotées comme sur place, de la dernière en bas à 1 en haut. Chacun se dresse au sommet
 * de son épingle, à l'extérieur, face à la chaussée : on le voit venir en abordant le virage. Calculé ici, dans la vue
 * 3D chargée à la demande, et non au lancement de l'application.
 */
export function hairpinSigns(layout: WorldLayout): HairpinSign[] {
  const out: HairpinSign[] = [];
  for (const e of layout.edges) {
    if (!e.def.numberedHairpins) continue;
    const pins = findHairpins(e).slice(0, e.def.numberedHairpins);
    pins.forEach((h, i) => {
      const p = e.pointAt(h.s);
      const side = sideOf(e.headingAt(h.s));
      // À l'extérieur du virage. Côté négatif de `sideOf` : la droite dans le sens de définition (voir la clôture, `world.ts`).
      const lat = (h.turn > 0 ? 1 : -1) * (ROAD_HALF + SIGN_GAP_M);
      const x = p.x + side.x * lat;
      const z = p.z + side.z * lat;
      out.push({ number: pins.length - i, altitude: e.altitudeAt(h.s) + (e.def.datumM ?? 0), x, y: layout.groundY(x, z), z, facing: Math.atan2(p.z - z, p.x - x) });
    });
  }
  return out;
}

/**
 * Planche des faces : une case par panneau, « VIRAGE », le grand numéro, l'altitude. Blanc à liseré bleu, lisible de
 * loin. `undefined` hors navigateur (tests).
 */
function signAtlas(signs: readonly HairpinSign[]): THREE.CanvasTexture | undefined {
  if (typeof document === 'undefined' || !signs.length) return undefined;
  const rows = Math.ceil(signs.length / PER_ROW);
  const canvas = document.createElement('canvas');
  canvas.width = PER_ROW * CELL_PX;
  canvas.height = rows * CELL_PX;
  const ctx = canvas.getContext('2d')!;
  const font = '"Barlow Condensed", "Arial Narrow", "Segoe UI", system-ui, sans-serif';
  signs.forEach((s, i) => {
    const x0 = (i % PER_ROW) * CELL_PX;
    const y0 = Math.floor(i / PER_ROW) * CELL_PX;
    ctx.fillStyle = SIGN_BLUE;
    ctx.fillRect(x0, y0, CELL_PX, CELL_PX);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x0 + 12, y0 + 12, CELL_PX - 24, CELL_PX - 24);
    ctx.fillStyle = SIGN_BLUE;
    ctx.fillRect(x0 + 12, y0 + 12, CELL_PX - 24, 52);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 40px ${font}`;
    ctx.fillText('VIRAGE', x0 + CELL_PX / 2, y0 + 40);
    ctx.fillStyle = SIGN_BLUE;
    ctx.font = `700 124px ${font}`;
    ctx.fillText(String(s.number), x0 + CELL_PX / 2, y0 + 138);
    ctx.font = `600 34px ${font}`;
    ctx.fillText(`${Math.round(s.altitude)} m`, x0 + CELL_PX / 2, y0 + 216);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Les panneaux des virages : un poteau, un cadre, et la face sur les deux côtés (lisible en montant comme en
 * descendant). Deux maillages pour tous : les faces partagent une seule planche (`signAtlas`).
 */
export function buildHairpinSigns(layout: WorldLayout): THREE.Group {
  const g = new THREE.Group();
  const signs = hairpinSigns(layout);
  if (!signs.length) return g;
  const atlas = signAtlas(signs);
  const rows = Math.ceil(signs.length / PER_ROW);
  const frames: THREE.BufferGeometry[] = [];
  const faces: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  signs.forEach((s, i) => {
    // Repère du panneau : z local vers la chaussée.
    m.makeRotationY(Math.PI / 2 - s.facing).setPosition(s.x, s.y, s.z);
    frames.push(new THREE.BoxGeometry(0.09, SIGN_BASE_M + SIGN_H, 0.09).translate(0, (SIGN_BASE_M + SIGN_H) / 2, -0.06).applyMatrix4(m));
    frames.push(new THREE.BoxGeometry(SIGN_W + 0.06, SIGN_H + 0.06, 0.05).translate(0, SIGN_BASE_M + SIGN_H / 2, 0).applyMatrix4(m));
    // Case de la planche : u de gauche à droite, v du bas vers le haut (la première rangée est en haut).
    const u0 = (i % PER_ROW) / PER_ROW;
    const u1 = u0 + 1 / PER_ROW;
    const v1 = 1 - Math.floor(i / PER_ROW) / rows;
    const v0 = v1 - 1 / rows;
    for (const back of [false, true]) {
      const plane = new THREE.PlaneGeometry(SIGN_W, SIGN_H);
      plane.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v1, u1, v1, u0, v0, u1, v0], 2));
      if (back) plane.rotateY(Math.PI);
      faces.push(plane.translate(0, SIGN_BASE_M + SIGN_H / 2, back ? -0.03 : 0.03).applyMatrix4(m));
    }
  });
  const frame = new THREE.Mesh(merge(frames), new THREE.MeshStandardNodeMaterial({ color: PALETTE.gantry, roughness: 0.6 }));
  frame.castShadow = true;
  // `mergeGeometries` et non `merge`, qui ne garde pas les coordonnées de texture.
  const face = new THREE.Mesh(mergeGeometries(faces)!, new THREE.MeshStandardNodeMaterial({ ...(atlas ? { map: atlas } : { color: 0xffffff }), roughness: 0.7 }));
  g.add(frame, face);
  return g;
}
