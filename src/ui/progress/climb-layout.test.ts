import { describe, expect, it } from 'vitest';
import { climbOf } from '../../domain/progress/climb';
import { climbLayout, type Box, type Size } from './climb-layout';

/** Les cinq appareils des tests, une petite fenêtre d'ordinateur et une fenêtre large mais basse. */
const SIZES: [string, Size][] = [
  ['desktop et mac', { width: 1280, height: 800 }],
  ['ipad', { width: 1194, height: 834 }],
  ['pixel9', { width: 915, height: 412 }],
  ['iphone13', { width: 844, height: 390 }],
  ['iphone13 avec encoche', { width: 844, height: 390, insets: { top: 0, right: 47, bottom: 21, left: 47 } }],
  ['fenêtre étroite', { width: 1000, height: 760 }],
  ['fenêtre basse', { width: 1280, height: 640 }],
];

const apart = (a: Box, b: Box) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;

describe.each(SIZES)('la montée sur %s', (_, size) => {
  // Aucun niveau intermédiaire, un seul, quatre ; en début et en fin de niveau.
  const cases = [13, 12, 14, 1].flatMap((level) => [0, 99].map((into) => climbLayout(size, climbOf({ level, into, span: 100 }))));

  it('tient à l’écran : carte, panneau, montgolfière et barre du bas', () => {
    for (const l of cases) {
      for (const box of [l.level, l.next, l.summit, l.balloon, l.dock]) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.x + box.w).toBeLessThanOrEqual(size.width);
        expect(box.y + box.h).toBeLessThanOrEqual(size.height);
      }
    }
  });

  it('ne fait se recouvrir ni le niveau, ni la carte, ni le panneau, ni la montgolfière', () => {
    for (const l of cases) {
      const boxes = [l.level, l.next, l.summit, l.balloon];
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(apart(a, b), JSON.stringify([a, b])).toBe(true)));
    }
  });

  it('garde la route au-dessus de la barre du bas et sous les boutons du haut', () => {
    for (const l of cases) {
      expect(l.markers[0]!.y).toBeLessThanOrEqual(l.dock.y);
      expect(l.summit.y).toBeGreaterThanOrEqual(l.nav.top);
    }
  });
});

describe('le coureur', () => {
  const size = SIZES[0]![1];
  const riderAt = (into: number) => climbLayout(size, climbOf({ level: 12, into, span: 100 })).rider;

  it('avance avec les points, sans dépasser la borne suivante', () => {
    expect(riderAt(100).x).toBeGreaterThan(riderAt(0).x);
    const l = climbLayout(size, climbOf({ level: 12, into: 100, span: 100 }));
    expect(l.rider.x).toBeLessThan(l.road[2]!.x);
  });
});
