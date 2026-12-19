/**
 * L'ouverture de la porte à l'écran : la seule partie du garage qui laisse voir la route dessinée dessous
 * (docs/performance.md, « Le monde derrière la porte »). La pièce est opaque partout ailleurs (vérifié par le test).
 */
import * as THREE from 'three/webgpu';
import { cornersOf, OBJECTS, ROOM } from '../../domain/garage/layout';
import type { ScreenRect } from '../core/canvas-clip';
import { quadToQuad, type Point } from '../core/quad-to-quad';
import { garageCamera, type CameraFrame } from './garage-camera';

/** Marge autour de l'ouverture, en px : un bord de pixel ne doit jamais manquer. */
const MARGIN_PX = 4;

const D = OBJECTS.door;
/** Le trou dans le mur du fond. */
const HOLE = cornersOf({ min: [D.min[0], 0, ROOM.back], max: [D.max[0], D.max[1], ROOM.back] });

const lens = new THREE.PerspectiveCamera();
const v = new THREE.Vector3();

const same = (a: CameraFrame, b: CameraFrame) =>
  Math.abs(a.fov - b.fov) < 1e-6 &&
  (['x', 'y', 'z'] as const).every((k) => Math.abs(a.position[k] - b.position[k]) < 1e-6 && Math.abs(a.target[k] - b.target[k]) < 1e-6);

function aim(camera: CameraFrame, aspect: number): void {
  lens.fov = camera.fov;
  lens.aspect = aspect;
  lens.position.set(camera.position.x, camera.position.y, camera.position.z);
  lens.lookAt(camera.target.x, camera.target.y, camera.target.z);
  lens.updateProjectionMatrix();
  lens.updateMatrixWorld();
}

/** Les quatre coins du trou tels que `camera` les voit, en pixels CSS ; `undefined` si l'un d'eux est derrière elle. */
function holeOnScreen(camera: CameraFrame, width: number, height: number): Point[] | undefined {
  aim(camera, width / height);
  const out: Point[] = [];
  const corners: [number, number][] = [[D.min[0], 0], [D.max[0], 0], [D.max[0], D.max[1]], [D.min[0], D.max[1]]];
  for (const [x, y] of corners) {
    v.set(x, y, ROOM.back).applyMatrix4(lens.matrixWorldInverse);
    if (v.z > -lens.near) return undefined;
    v.applyMatrix4(lens.projectionMatrix);
    out.push({ x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height });
  }
  return out;
}

/**
 * La transformation CSS (origine en haut à gauche) qui pose l'image de la route, dessinée pour le cadrage `from`, sur la
 * porte vue par le cadrage `to` : la caméra zoome sans que le monde soit redessiné. `undefined` : rien à déformer.
 */
export function doorWarp(from: CameraFrame, to: CameraFrame, width: number, height: number): string | undefined {
  if (same(from, to)) return undefined;
  const a = holeOnScreen(from, width, height);
  const b = holeOnScreen(to, width, height);
  return a && b ? quadToQuad(a, b) : undefined;
}

/**
 * Le rectangle de l'ouverture, en pixels CSS du canevas du garage (`width` × `height`), tant que la caméra est à sa place.
 * `undefined` dès qu'elle en a bougé (le départ) : toute la route se dessine.
 */
export function doorOpening(camera: CameraFrame, width: number, height: number): ScreenRect | undefined {
  if (!same(camera, garageCamera(width / height))) return undefined;
  aim(camera, width / height);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [x, y, z] of HOLE) {
    v.set(x, y, z).project(lens);
    xs.push(((v.x + 1) / 2) * width);
    ys.push(((1 - v.y) / 2) * height);
  }
  const left = Math.max(0, Math.floor(Math.min(...xs) - MARGIN_PX));
  const top = Math.max(0, Math.floor(Math.min(...ys) - MARGIN_PX));
  const right = Math.min(width, Math.ceil(Math.max(...xs) + MARGIN_PX));
  const bottom = Math.min(height, Math.ceil(Math.max(...ys) + MARGIN_PX));
  return { x: left, y: top, w: right - left, h: bottom - top };
}
