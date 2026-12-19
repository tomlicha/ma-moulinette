import { describe, expect, it } from 'vitest';
import { RideUnderlayView, type UnderlaySection } from './ride-underlay-view';

function section() {
  const classes = new Set<string>();
  const canvas = { style: { transform: '', transformOrigin: '' } };
  return { hidden: true, canvas, querySelector: () => canvas, classes, classList: { add: (c: string) => void classes.add(c), remove: (c: string) => void classes.delete(c) } };
}

describe('RideUnderlayView', () => {
  it('show : la section Sortie visible sous l’accueil, sans changer d’écran', () => {
    const s = section();
    const hash = '#accueil';
    new RideUnderlayView(s).show();
    // `hidden` reste : le garage (garage-kit.ts) libère sa scène dès que la Sortie se démasque.
    expect(s.hidden).toBe(true);
    expect(s.classes.has('ride-underlay')).toBe(true);
    expect(hash).toBe('#accueil');
  });

  it('hide : la section reprend sa place cachée', () => {
    const s = section();
    const v = new RideUnderlayView(s);
    v.show();
    v.hide();
    expect(s.hidden).toBe(true);
    expect(s.classes.has('ride-underlay')).toBe(false);
  });

  it('warp : l’image déformée pour suivre la porte, rendue telle quelle en la quittant', () => {
    const s: UnderlaySection & ReturnType<typeof section> = section();
    const v = new RideUnderlayView(s);
    v.warp('matrix3d(zoom)');
    expect(s.canvas.style).toEqual({ transform: 'matrix3d(zoom)', transformOrigin: '0 0' });
    for (const leave of [() => v.hide(), () => v.clear()]) {
      v.warp('matrix3d(zoom)');
      leave();
      expect(s.canvas.style.transform).toBe('');
    }
  });

  it('clear : le passage, la section reste comme le routeur l’a mise, sans la classe', () => {
    const s = section();
    const v = new RideUnderlayView(s);
    v.show();
    s.hidden = false; // router.go('sortie')
    v.clear();
    expect(s.hidden).toBe(false);
    expect(s.classes.has('ride-underlay')).toBe(false);
    expect(s.classes.has('ride-arriving')).toBe(true);
  });
});
