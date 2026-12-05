import * as THREE from 'three/webgpu';
import { cornersOf, OBJECTS } from '../../domain/garage/layout';
import { describe, expect, it } from 'vitest';
import { garageCamera, HALF_HEIGHT, HALF_WIDTH } from './garage-camera';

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

describe('le tapis de course tient à l’écran', () => {
  const SCREENS = { desktop: 1280 / 800, mac: 1280 / 800, pixel9: 915 / 412, iphone13: 844 / 390, ipad: 1194 / 834 };

  it.each(Object.entries(SCREENS))('%s : entier, avec une marge, sans toucher le bas de l’écran', (_, aspect) => {
    const c = garageCamera(aspect);
    const camera = new THREE.PerspectiveCamera(c.fov, aspect);
    camera.position.set(c.position.x, c.position.y, c.position.z);
    camera.lookAt(c.target.x, c.target.y, c.target.z);
    camera.updateMatrixWorld();
    for (const corner of cornersOf(OBJECTS.treadmill)) {
      const p = new THREE.Vector3(...corner).project(camera);
      expect(Math.abs(p.x)).toBeLessThan(0.94);
      expect(p.y).toBeGreaterThan(-0.92); // sur téléphone, le sol de devant arrive près du bord : « Rouler » est à sa droite
    }
  });
});
