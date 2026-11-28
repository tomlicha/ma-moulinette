import { describe, expect, it } from 'vitest';
import { ScreenRefresh } from './screen-refresh';

describe('ScreenRefresh', () => {
  it('ne redessine pas un écran qui n’a pas été dessiné (hors du champ de la caméra)', () => {
    const r = new ScreenRefresh(400);
    expect(r.due('a', 1)).toBe(false);
  });

  it('redessine un écran à l’image et lisible, une fois par contenu', () => {
    const r = new ScreenRefresh(400);
    r.drawnAt(1, 120);
    expect(r.due('a', 1.1)).toBe(true);
    expect(r.due('a', 1.2)).toBe(false);
    r.drawnAt(1.3, 120);
    expect(r.due('b', 1.35)).toBe(true);
  });

  it('ne redessine pas un écran trop loin pour se lire', () => {
    const r = new ScreenRefresh(400);
    r.drawnAt(1, 900);
    expect(r.due('a', 1.1)).toBe(false);
  });

  it('cesse de redessiner quand l’écran sort du champ', () => {
    const r = new ScreenRefresh(400, 0.5);
    r.drawnAt(1, 100);
    expect(r.due('a', 1.2)).toBe(true);
    expect(r.due('b', 1.6)).toBe(false);
  });

  it('redessine après une invalidation, même contenu', () => {
    const r = new ScreenRefresh(400);
    r.drawnAt(1, 100);
    expect(r.due('a', 1)).toBe(true);
    r.invalidate();
    expect(r.due('a', 1.1)).toBe(true);
  });
});
