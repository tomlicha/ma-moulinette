import { describe, expect, it } from 'vitest';
import { knitShade, knitTexture } from './sock-knit';

/** L'éclat le plus clair et le plus sombre autour de la chaussette, à la coupe `u`. */
function range(u: number): number {
  const v = Array.from({ length: 720 }, (_, i) => knitShade(u, (i / 720) * Math.PI * 2));
  return Math.max(...v) - Math.min(...v);
}

describe('knitShade : le tricot de la chaussette', () => {
  it('la jambe est côtelée, plus marquée que le liseré', () => {
    expect(range(2.5)).toBeGreaterThan(0.15);
    expect(range(2.5)).toBeGreaterThan(range(0.6));
  });

  it('reste un éclat, de 0 à 1, sans jamais noircir la couleur', () => {
    for (let u = 0; u <= 15; u += 0.13)
      for (let a = 0; a < Math.PI * 2; a += 0.11) {
        expect(knitShade(u, a)).toBeLessThanOrEqual(1);
        expect(knitShade(u, a)).toBeGreaterThan(0.4);
      }
  });

  it('donne une texture opaque qui se répète autour de la chaussette', () => {
    const t = knitTexture(15);
    expect(t.image.data![3]).toBe(255);
    expect(t.image.width).toBeGreaterThanOrEqual(256);
    t.dispose();
  });
});
