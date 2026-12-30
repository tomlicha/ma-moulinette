import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { cornersOf, OBJECTS, ROOM, VISITOR_PLACES, centerOf } from '../../domain/garage/layout';
import { chaseStart } from '../core/ride-feel';
import { blendFrames, chaseFrame, frameFor, garageCamera, type CameraFrame } from './garage-camera';
import { doorOpening, doorWarp } from './garage-opening';
import { buildGarageRoom } from './garage-room';

/** Les cinq appareils, et un écran très large (3440 × 1440). */
const SCREENS = [
  ['desktop', 1280, 800],
  ['mac', 1280, 800],
  ['pixel9', 915, 412],
  ['iphone13', 844, 390],
  ['ipad', 1194, 834],
  ['ultralarge', 3440, 1440],
] as const;

function lens(frame: CameraFrame, aspect: number): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(frame.fov, aspect, 0.1, 60);
  camera.position.set(frame.position.x, frame.position.y, frame.position.z);
  camera.lookAt(frame.target.x, frame.target.y, frame.target.z);
  camera.updateMatrixWorld();
  return camera;
}

describe('l’ouverture de la porte à l’écran', () => {
  it.each(SCREENS)('%s : contient toute la porte et les amis dehors, et n’est qu’une partie de l’écran', (_, w, h) => {
    const c = garageCamera(w / h);
    const r = doorOpening(c, w, h)!;
    const camera = lens(c, w / h);
    const D = OBJECTS.door;
    const hole = cornersOf({ min: [D.min[0], 0, ROOM.back], max: [D.max[0], D.max[1], ROOM.back] });
    for (const p of [...hole, ...VISITOR_PLACES.map(centerOf)]) {
      const v = new THREE.Vector3(...p).project(camera);
      const x = ((v.x + 1) / 2) * w;
      const y = ((1 - v.y) / 2) * h;
      expect(x).toBeGreaterThanOrEqual(r.x);
      expect(x).toBeLessThanOrEqual(r.x + r.w);
      expect(y).toBeGreaterThanOrEqual(r.y);
      expect(y).toBeLessThanOrEqual(r.y + r.h);
    }
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w).toBeLessThanOrEqual(w);
    expect(r.y + r.h).toBeLessThanOrEqual(h);
    expect((r.w * r.h) / (w * h)).toBeLessThan(0.4);
  });

  // Ce qui autorise à ne dessiner la route que là : partout ailleurs, la pièce est opaque.
  it.each(SCREENS)('%s : hors de l’ouverture, chaque rayon de la caméra rencontre la pièce', (_, w, h) => {
    const canvas = () => ({ width: 8, height: 8 }) as HTMLCanvasElement;
    const room = buildGarageRoom({ board: canvas(), blankBoard: canvas(), poster: canvas(), screen: canvas(), records: canvas(), wall: [canvas(), canvas(), canvas(), canvas()] });
    room.skyShield.visible = true;
    room.setDoor(1); // la porte levée sur la route
    room.root.updateMatrixWorld(true);
    const c = garageCamera(w / h);
    const r = doorOpening(c, w, h)!;
    const camera = lens(c, w / h);
    const ray = new THREE.Raycaster();
    const holes: string[] = [];
    const COLS = 64;
    const ROWS = 36;
    for (let i = 0; i <= COLS; i++)
      for (let j = 0; j <= ROWS; j++) {
        const x = (i / COLS) * w;
        const y = (j / ROWS) * h;
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) continue;
        // Un poil vers l’intérieur : un rayon pile sur le bord de l’écran ne dit rien.
        ray.setFromCamera(new THREE.Vector2(((x / w) * 2 - 1) * 0.999, (1 - (y / h) * 2) * 0.999), camera);
        const opaque = ray.intersectObject(room.root, true).some((hit) => !((hit.object as THREE.Mesh).material as THREE.Material).transparent);
        if (!opaque) holes.push(`${Math.round(x)},${Math.round(y)}`);
      }
    expect(holes).toEqual([]);
  });

  it('au départ, la caméra qui avance : plus de découpe, toute la route se dessine', () => {
    const home = garageCamera(16 / 10);
    const chase = chaseFrame({ x: 1.875, z: -3.4, yaw: Math.PI }, chaseStart(0, 0));
    for (const k of [0.01, 0.3, 0.7, 1]) expect(doorOpening(blendFrames(home, chase, k), 1280, 800)).toBeUndefined();
    expect(doorOpening(blendFrames(home, chase, 0), 1280, 800)).toBeDefined();
  });

  it('un cadrage d’une autre forme d’écran (pas encore recalculé) ne découpe rien', () => {
    expect(doorOpening(garageCamera(844 / 390), 1194, 834)).toBeUndefined();
  });
});

describe('l’image derrière la porte suit la caméra', () => {
  const D = OBJECTS.door;
  const corners = [D.min[0], D.max[0]].flatMap((x) => [0, D.max[1]].map((y) => [x, y, ROOM.back] as const));
  const onScreen = (c: CameraFrame, w: number, h: number) => {
    const camera = lens(c, w / h);
    return corners.map((p) => {
      const v = new THREE.Vector3(...p).project(camera);
      return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
    });
  };
  /** Ce que le navigateur fait d'un `matrix3d` sur un point du canevas (origine en haut à gauche). */
  const apply = (css: string, p: { x: number; y: number }) => {
    const m = css.slice('matrix3d('.length, -1).split(',').map(Number);
    const at = (row: number) => m[row]! * p.x + m[row + 4]! * p.y + m[row + 12]!;
    return { x: at(0) / at(3), y: at(1) / at(3) };
  };

  it.each(SCREENS)('%s : au vestiaire, au vélo, à la vitrine et en chemin, les coins de la porte restent sur la porte', (_, w, h) => {
    const room = garageCamera(w / h);
    for (const focus of ['rider', 'bike', 'showcase'] as const) {
      const close = frameFor(focus, w / h, { x: 0, z: 0 }, 0.6);
      for (const k of [0.25, 0.5, 1]) {
        const to = blendFrames(room, close, k);
        const css = doorWarp(room, to, w, h)!;
        const wanted = onScreen(to, w, h);
        onScreen(room, w, h).forEach((p, i) => {
          const at = apply(css, p);
          expect(at.x).toBeCloseTo(wanted[i]!.x, 1);
          expect(at.y).toBeCloseTo(wanted[i]!.y, 1);
        });
      }
    }
  });

  it('même cadrage : rien à déformer', () => {
    expect(doorWarp(garageCamera(1.6), garageCamera(1.6), 1280, 800)).toBeUndefined();
  });
});
