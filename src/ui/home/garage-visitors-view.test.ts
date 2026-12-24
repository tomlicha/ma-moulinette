import { describe, expect, it } from 'vitest';
import { spread } from './garage-visitors-view';

describe('spread : les noms derrière la porte ne se recouvrent pas', () => {
  it('laisse à leur place ceux qui ne se touchent pas', () => {
    expect(spread([{ x: 100, w: 60 }, { x: 300, w: 60 }], 6)).toEqual([100, 300]);
  });

  it('écarte les voisins autour de leur milieu, dans l’ordre rendu', () => {
    expect(spread([{ x: 500, w: 140 }, { x: 440, w: 100 }], 6)).toEqual([533, 407]);
  });

  it('un groupe écarté ne vient pas recouvrir le voisin', () => {
    const [a, b, c] = spread([{ x: 0, w: 100 }, { x: 110, w: 100 }, { x: 120, w: 100 }], 0);
    expect(b! - a!).toBeGreaterThanOrEqual(100);
    expect(c! - b!).toBeGreaterThanOrEqual(100);
  });

  it('écarte trois noms serrés', () => {
    const [a, b, c] = spread([{ x: 400, w: 100 }, { x: 410, w: 100 }, { x: 420, w: 100 }], 0);
    expect([a, b, c]).toEqual([310, 410, 510]);
  });
});
