import * as THREE from 'three/webgpu';
import { BENCH, centerOf, cornersOf, OBJECTS, SCREEN_FACE, SPOTS, VISITOR_PLACES, WALL_POSTERS, type Box } from '../../domain/garage/layout';
import { placeFaces } from '../../domain/garage/showcase';
import { describe, expect, it } from 'vitest';
import { CHASE_BACK_M, chaseStart, LOOK_AHEAD_M } from '../core/ride-feel';
import { CHASE_BACK_M as PORTAL_CHASE_BACK_M, passagePose, toWorld } from '../../domain/garage/portal';
import { blendFrames, chaseFrame, computerFrame, focusFrame, frameFor, garageCamera, HALF_HEIGHT, HALF_WIDTH, RIDER_BOX, wallFrame, type CameraFrame } from './garage-camera';

/** Demi-largeur et demi-hauteur vues à la distance de la cible. */
function seen(aspect: number) {
  const c = garageCamera(aspect);
  const d = Math.hypot(c.position.x - c.target.x, c.position.y - c.target.y, c.position.z - c.target.z);
  const t = Math.tan((c.fov * Math.PI) / 360);
  return { halfW: d * t * aspect, halfH: d * t };
}

describe('garageCamera', () => {
  // Ordinateur et Mac, Pixel 9 et iPhone 13 couchés, iPad couché.
  for (const [name, w, h] of [['desktop', 1280, 800], ['pixel9', 915, 412], ['iphone13', 844, 390], ['ipad', 1194, 834]] as const) {
    it(`${name} : tout le garage tient à l’écran`, () => {
      const s = seen(w / h);
      expect(s.halfW).toBeGreaterThanOrEqual(HALF_WIDTH - 1e-9);
      expect(s.halfH).toBeGreaterThanOrEqual(HALF_HEIGHT - 1e-9);
    });
  }

  it('sur un écran large, la largeur ne force pas à reculer : la hauteur décide', () => {
    expect(seen(2.6).halfH).toBeLessThan(HALF_HEIGHT * 1.02); // la plongée l'éloigne à peine
  });
});

describe('chaque objet à toucher tient à l’écran', () => {
  const SCREENS = { desktop: 1280 / 800, mac: 1280 / 800, pixel9: 915 / 412, iphone13: 844 / 390, ipad: 1194 / 834 };

  it.each(Object.entries(SCREENS))('%s : aucun ne dépasse, ni sur les côtés ni en bas', (_, aspect) => {
    const c = garageCamera(aspect);
    const camera = new THREE.PerspectiveCamera(c.fov, aspect);
    camera.position.set(c.position.x, c.position.y, c.position.z);
    camera.lookAt(c.target.x, c.target.y, c.target.z);
    camera.updateMatrixWorld();
    for (const [name, box] of Object.entries(OBJECTS))
      for (const corner of cornersOf(box)) {
        const p = new THREE.Vector3(...corner).project(camera);
        expect(Math.abs(p.x), name).toBeLessThanOrEqual(1);
        expect(p.y, name).toBeGreaterThan(-0.92); // sur téléphone, le sol de devant arrive près du bord : « Rouler » est à sa droite
        expect(p.y, name).toBeLessThan(1);
      }
  });
});

describe('les flèches de l’affiche', () => {
  it.each([['iphone13', 844, 390], ['pixel9', 915, 412]] as const)('%s : deux cibles distinctes pour un doigt', (_, w, h) => {
    const c = garageCamera(w / h);
    const camera = new THREE.PerspectiveCamera(c.fov, w / h);
    camera.position.set(c.position.x, c.position.y, c.position.z);
    camera.lookAt(c.target.x, c.target.y, c.target.z);
    camera.updateMatrixWorld();
    const [a, b] = [OBJECTS.posterPrev, OBJECTS.posterNext].map((box) => {
      const p = new THREE.Vector3(...centerOf(box)).project(camera);
      return [(p.x * w) / 2, (p.y * h) / 2] as const;
    });
    expect(Math.hypot(a![0] - b![0], a![1] - b![1])).toBeGreaterThanOrEqual(44);
  });
});

describe('les amis dehors se voient par la porte', () => {
  const SCREENS = { desktop: 1280 / 800, mac: 1280 / 800, pixel9: 915 / 412, iphone13: 844 / 390, ipad: 1194 / 834 };

  it.each(Object.entries(SCREENS))('%s : chacun tombe dans l’ouverture', (_, aspect) => {
    const c = garageCamera(aspect);
    const camera = new THREE.PerspectiveCamera(c.fov, aspect);
    camera.position.set(c.position.x, c.position.y, c.position.z);
    camera.lookAt(c.target.x, c.target.y, c.target.z);
    camera.updateMatrixWorld();
    const project = (p: readonly [number, number, number]) => new THREE.Vector3(...p).project(camera);
    const door = cornersOf(OBJECTS.door).map(project);
    const x = door.map((p) => p.x);
    const y = door.map((p) => p.y);
    for (const place of VISITOR_PLACES) {
      const p = project(centerOf(place));
      expect(p.x).toBeGreaterThan(Math.min(...x));
      expect(p.x).toBeLessThan(Math.max(...x));
      expect(p.y).toBeGreaterThan(Math.min(...y));
      expect(p.y).toBeLessThan(Math.max(...y));
    }
  });
});

describe('chaseFrame', () => {
  it('à la fin du départ, la caméra du garage est celle de la poursuite', () => {
    const pose = chaseStart(0, 0);
    const c = chaseFrame({ x: 1.875, z: -3.4, yaw: Math.PI }, pose);
    expect(c.position.x).toBeCloseTo(1.875, 6);
    expect(c.position.y).toBeCloseTo(1.85, 6);
    expect(c.position.z).toBeCloseTo(1.0, 6);
    expect(c.fov).toBe(58);
    expect(c.target.z).toBeLessThan(-3.4);
    expect(c.target.x).toBeCloseTo(1.875, 6);
    // Le regard plonge de l'angle de la poursuite, sur la distance qui va jusqu'au point visé.
    const dz = c.position.z - c.target.z;
    expect(Math.atan2(c.target.y - c.position.y, dz)).toBeCloseTo(pose.pitchRad, 6);
    expect(Math.hypot(dz, c.target.y - c.position.y)).toBeCloseTo(pose.backM + LOOK_AHEAD_M, 6);
  });
});

describe('blendFrames', () => {
  it('blendFrames : 0 rend le garage, 1 la poursuite, borné au-delà', () => {
    const a = garageCamera(16 / 9);
    const b = chaseFrame({ x: 1.875, z: -3.4, yaw: Math.PI }, chaseStart(0, 0));
    expect(blendFrames(a, b, 0)).toEqual(a);
    expect(blendFrames(a, b, 1)).toEqual(b);
    expect(blendFrames(a, b, -1)).toEqual(a);
    expect(blendFrames(a, b, 2)).toEqual(b);
    const m = blendFrames(a, b, 0.5);
    expect(m.fov).toBeCloseTo((a.fov + b.fov) / 2, 9);
    expect(m.position.z).toBeCloseTo((a.position.z + b.position.z) / 2, 9);
  });
});

describe('porte sur le monde', () => {
  it('le recul de la poursuite du domaine est celui de la route', () => {
    expect(PORTAL_CHASE_BACK_M).toBe(CHASE_BACK_M);
  });

  it('cameraStaysAboveRoad : ramenée dans le monde, la caméra du garage reste au-dessus de la route de départ', () => {
    const world = { x: 0, y: 12, z: 0, heading: 1.1 };
    const p = { garage: passagePose(), world };
    for (const aspect of [16 / 10, 844 / 390, 1194 / 834]) {
      const c = garageCamera(aspect);
      expect(toWorld(p, c.position).y).toBeGreaterThanOrEqual(world.y + 1);
    }
  });
});

/** Où tombent les coins d'une boîte sur l'écran, de 0 à 1 (x vers la droite, y vers le bas). */
function onScreen(c: CameraFrame, aspect: number, box: Box) {
  const camera = new THREE.PerspectiveCamera(c.fov, aspect, 0.05, 60);
  camera.position.set(c.position.x, c.position.y, c.position.z);
  camera.lookAt(c.target.x, c.target.y, c.target.z);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  return cornersOf(box).map(([x, y, z]) => {
    const v = new THREE.Vector3(x, y, z).project(camera);
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
  });
}
const riderAt = (at: { x: number; z: number }): Box => ({
  min: [at.x - RIDER_BOX.halfWidth, 0, at.z - RIDER_BOX.halfDepth],
  max: [at.x + RIDER_BOX.halfWidth, RIDER_BOX.height, at.z + RIDER_BOX.halfDepth],
});

describe('focusFrame : la caméra du vestiaire', () => {
  it.each([
    ['iphone13', 844 / 390, 0.5],
    ['pixel9', 915 / 412, 0.5],
    ['desktop', 1280 / 800, 0.66],
    ['ipad', 1194 / 834, 0.66],
  ])('%s : le personnage tient en pied dans la part libre, à gauche du panneau', (_, aspect, free) => {
    const pts = onScreen(focusFrame(aspect, 'rider', SPOTS.dressing, free), aspect, riderAt(SPOTS.dressing));
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0.03);
    expect(Math.max(...xs)).toBeLessThanOrEqual(free - 0.03);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0.03);
    expect(Math.max(...ys)).toBeLessThanOrEqual(0.97);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.6);
  });

  it.each([
    ['iphone13', 844 / 390, 0.5],
    ['pixel9', 915 / 412, 0.5],
    ['desktop', 1280 / 800, 0.66],
    ['ipad', 1194 / 834, 0.66],
  ])('%s : rien, pas même le banc, ne cache le personnage à la caméra du vestiaire', (_, aspect, free) => {
    const c = focusFrame(aspect, 'rider', SPOTS.dressing, free);
    const hidden = (to: readonly [number, number, number], box: Box) => {
      for (let k = 0; k <= 400; k++) {
        const t = k / 400;
        const p = [c.position.x + (to[0] - c.position.x) * t, c.position.y + (to[1] - c.position.y) * t, c.position.z + (to[2] - c.position.z) * t];
        if (p[0]! > box.min[0] && p[0]! < box.max[0] && p[1]! > box.min[1] && p[1]! < box.max[1] && p[2]! > box.min[2] && p[2]! < box.max[2]) return true;
      }
      return false;
    };
    for (const p of cornersOf(riderAt(SPOTS.dressing))) expect(hidden(p, BENCH)).toBe(false);
  });

  it.each([
    ['iphone13', 844 / 390, 0.5],
    ['desktop', 1280 / 800, 0.66],
  ])('%s : le vélo tient dans la part libre, et en grand', (_, aspect, free) => {
    const pts = onScreen(focusFrame(aspect, 'bike', SPOTS.dressing, free), aspect, OBJECTS.bike);
    const xs = pts.map((p) => p.x);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0.03);
    expect(Math.max(...xs)).toBeLessThanOrEqual(free - 0.03);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.45 * free);
    expect(pts.every((p) => p.y >= 0.03 && p.y <= 0.97)).toBe(true);
  });

  it.each([
    ['iphone13', 844 / 390, 0.5],
    ['pixel9', 915 / 412, 0.5],
    ['desktop', 1280 / 800, 0.62],
    ['ipad', 1194 / 834, 0.62],
  ])('%s : la vitrine tient dans la part libre, assez grande pour lire ses places', (_, aspect, free) => {
    const pts = onScreen(focusFrame(aspect, 'showcase', SPOTS.dressing, free), aspect, OBJECTS.showcase);
    const xs = pts.map((p) => p.x);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0.03);
    expect(Math.max(...xs)).toBeLessThanOrEqual(free - 0.03);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.6 * free);
    expect(pts.every((p) => p.y >= 0.03 && p.y <= 0.97)).toBe(true);
  });

  it.each([
    ['iphone13', 844 / 390, 0.5],
    ['pixel9', 915 / 412, 0.5],
    ['desktop', 1280 / 800, 0.62],
    ['ipad', 1194 / 834, 0.62],
  ])('%s : à l’écran, deux places voisines de la vitrine ne se chevauchent pas', (_, aspect, free) => {
    const frame = focusFrame(aspect, 'showcase', SPOTS.showcase, free);
    const rects = placeFaces(22).map((b) => {
      const xs = onScreen(frame, aspect, b).map((p) => p.x);
      return { x0: Math.min(...xs), x1: Math.max(...xs) };
    });
    for (let i = 0; i < rects.length; i++) {
      if (i % 11 === 10) continue; // fin de rangée
      expect(rects[i]!.x1).toBeLessThanOrEqual(rects[i + 1]!.x0 + 1e-6);
    }
  });

  it('le cadrage du garage reste celui de garageCamera', () => {
    expect(frameFor('room', 1.6, SPOTS.dressing, 0.66)).toEqual(garageCamera(1.6));
    expect(frameFor('rider', 1.6, SPOTS.dressing, 0.66)).toEqual(focusFrame(1.6, 'rider', SPOTS.dressing, 0.66));
    // La fiche : le même cadrage, sur la place où il est.
    expect(frameFor('sheet', 1.6, SPOTS.home, 0.66)).toEqual(focusFrame(1.6, 'rider', SPOTS.home, 0.66));
  });
});

describe('computerFrame : la caméra devant l’écran de l’ordinateur', () => {
  it.each([['desktop', 1280 / 800], ['ipad', 1194 / 834], ['iphone13', 844 / 390]])('%s : l’écran de face, presque plein cadre', (_, aspect) => {
    const c = computerFrame(aspect as number);
    const pts = onScreen(c, aspect as number, SCREEN_FACE);
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    for (const v of [...xs, ...ys]) {
      expect(v).toBeGreaterThanOrEqual(0.08);
      expect(v).toBeLessThanOrEqual(0.92);
    }
    expect(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))).toBeGreaterThanOrEqual(0.75);
    const top = ys.filter((y) => y < 0.5);
    expect(Math.max(...top) - Math.min(...top)).toBeLessThan(0.001); // les coins du haut au même niveau
  });

  it('c’est le cadrage du point de vue « ordinateur »', () => {
    expect(frameFor('computer', 1.6, SPOTS.dressing, 1)).toEqual(computerFrame(1.6));
  });
});

describe('le mur des sorties', () => {
  const band = { top: 0.14, bottom: 0.74 };
  /** Où tombent les coins des affiches à l’écran, de 0 à 1. */
  const corners = (aspect: number) => {
    const frame = wallFrame(aspect, band);
    const camera = new THREE.PerspectiveCamera(frame.fov, aspect, 0.01, 100);
    camera.position.set(frame.position.x, frame.position.y, frame.position.z);
    camera.lookAt(frame.target.x, frame.target.y, frame.target.z);
    camera.updateMatrixWorld();
    return WALL_POSTERS.flatMap(cornersOf).map(([x, y, z]) => {
      const v = new THREE.Vector3(x, y, z).project(camera);
      return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
    });
  };

  for (const [name, w, h] of [['desktop', 1280, 800], ['pixel9', 915, 412], ['iphone13', 844, 390], ['ipad', 1194, 834], ['fenêtre étroite', 750, 1000]] as const) {
    it(`${name} : les quatre affiches tiennent dans la bande`, () => {
      for (const p of corners(w / h)) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(1);
        expect(p.y).toBeGreaterThanOrEqual(band.top - 0.005);
        expect(p.y).toBeLessThanOrEqual(band.bottom + 0.005);
      }
    });
  }

  it('de niveau, face au mur, la première à gauche', () => {
    const f = wallFrame(844 / 390, band);
    expect(f.target.y).toBe(f.position.y);
    expect(f.target.z).toBe(f.position.z);
    expect(f.position.x).toBeLessThan(f.target.x);
    const c = corners(844 / 390);
    expect(c[0]!.x).toBeLessThan(c.at(-1)!.x);
  });

  it('frameFor le donne sous « wall »', () => {
    expect(frameFor('wall', 2, { x: 0, z: 0 }, 1, band)).toEqual(wallFrame(2, band));
  });
});

describe('la penderie ne mord pas sur l’affiche du parcours', () => {
  const SCREENS = { desktop: 1280 / 800, mac: 1280 / 800, pixel9: 915 / 412, iphone13: 844 / 390, ipad: 1194 / 834 };

  it.each(Object.entries(SCREENS))('%s : un peu de mur les sépare', (_, aspect) => {
    const c = garageCamera(aspect);
    const camera = new THREE.PerspectiveCamera(c.fov, aspect);
    camera.position.set(c.position.x, c.position.y, c.position.z);
    camera.lookAt(c.target.x, c.target.y, c.target.z);
    camera.updateMatrixWorld();
    const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).project(camera);
    // La caméra plonge : les verticales penchent, on compare donc à la même hauteur d’écran. Le bord droit de la
    // penderie est son arête du fond (corniche comprise), le bord gauche de l’affiche son cadre (garage-room.ts).
    const W = OBJECTS.wardrobe;
    const [low, high] = [at(W.max[0] + 0.02, 0, W.min[2]), at(W.max[0] + 0.02, W.max[1], W.min[2])];
    const P = OBJECTS.poster;
    for (const y of [P.min[1] - 0.035, P.max[1] + 0.035]) {
      const frame = at(P.min[0] - 0.035, y, P.max[2]);
      const edge = low.x + ((high.x - low.x) * (frame.y - low.y)) / (high.y - low.y);
      // En coordonnées d’écran de −1 à 1 : 0,008 fait 3 à 5 px selon l’appareil.
      expect(frame.x - edge).toBeGreaterThan(0.008);
    }
  });
});
