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
