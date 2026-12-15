import { describe, expect, it } from 'vitest';
import { SPOTS, spotBox } from './garage-spots';

describe('spotBox', () => {
  it('un objet assez grand garde son rectangle', () => {
    expect(spotBox({ x: 10, y: 20, w: 120, h: 80 })).toEqual({ x: 10, y: 20, w: 120, h: 80 });
  });

  it('un petit objet (l’enveloppe sur un téléphone) grandit jusqu’à 44 px, autour de son centre', () => {
    expect(spotBox({ x: 100, y: 50, w: 20, h: 10 })).toEqual({ x: 88, y: 33, w: 44, h: 44 });
  });
});

describe('SPOTS', () => {
  it('la penderie remplace le placard : elle ouvre la tenue, son étiquette toujours montrée', () => {
    expect(SPOTS.wardrobe).toEqual({ label: 'La penderie : ta tenue', tag: 'Penderie', always: true });
    expect(Object.keys(SPOTS)).not.toContain('locker');
  });
});
