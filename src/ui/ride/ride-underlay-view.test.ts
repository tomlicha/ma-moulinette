import { describe, expect, it } from 'vitest';
import { RideUnderlayView, type UnderlaySection } from './ride-underlay-view';

function section(): UnderlaySection & { classes: Set<string> } {
  const classes = new Set<string>();
  return { hidden: true, classes, classList: { add: (c) => void classes.add(c), remove: (c) => void classes.delete(c) } };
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
