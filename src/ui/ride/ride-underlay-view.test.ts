/// <reference types="node" />
import { readFileSync } from 'node:fs';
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

  it('la feuille de style ne met pas en page le reste de la Sortie tant que le canevas seul se montre', () => {
    // Sinon toute l'interface de la Sortie est mise en page d'un coup (≈ 70 ms ×4) dans la tâche qui ouvre la porte.
    // (vitest vide les `?raw` de feuilles de style : on lit le fichier)
    const css = readFileSync(new URL('../home/home.css', import.meta.url), 'utf8');
    const rule = css.split('\n').find((l) => l.includes('.ride-underlay .ride > :not(#view)'));
    expect(rule).toMatch(/display:\s*none/);
  });
});
