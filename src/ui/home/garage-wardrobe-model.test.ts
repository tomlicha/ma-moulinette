import { describe, expect, it } from 'vitest';
import type { DressState } from '../../app/dressing-state';
import type { ClosetContent } from '../../domain/progress/wardrobe/closet-content';
import { PIECES } from '../../domain/progress/wardrobe/pieces';
import { wardrobePanel } from './garage-wardrobe-model';

const jerseys = PIECES.filter((p) => p.slot === 'jersey');
const helmet = PIECES.find((p) => p.slot === 'helmet')!;
const content = (over: Partial<ClosetContent> = {}): ClosetContent => ({
  level: { level: 4, into: 0, span: 100 },
  owned: [...jerseys.slice(0, 7), helmet],
  sport: 'bike',
  outfit: { jersey: jerseys[1]!.id },
  figure: 'm',
  pending: undefined,
  challenges: [],
  ...over,
});
const state = (over: Partial<DressState> = {}): DressState => ({ mode: 'outfit', slot: 'jersey', page: 0, trying: undefined, content: content(), ...over });

describe('wardrobePanel : ce que montre le panneau du vestiaire', () => {
  it('en tête : Ma tenue, le niveau, Homme / Femme et Vélo / Course', () => {
    const p = wardrobePanel(state());
    expect(p.title).toBe('Ma tenue');
    expect(p.level).toBe('Niveau 4');
    expect(p.figures.map((f) => [f.label, f.pressed])).toEqual([['Homme', true], ['Femme', false]]);
    expect(p.sports.map((s) => [s.label, s.pressed])).toEqual([['Vélo', true], ['Course', false]]);
  });

  it('les emplacements du sport, celui qu’on regarde enfoncé, avec le nombre de pièces', () => {
    const p = wardrobePanel(state());
    expect(p.slots).toHaveLength(12);
    expect(p.slots[0]).toEqual({ slot: 'jersey', label: 'Maillot', count: 7, pressed: true });
    expect(wardrobePanel(state({ content: content({ sport: 'run' }) })).slots.map((s) => s.slot)).toEqual(['jersey', 'shorts', 'helmet', 'glasses', 'lens', 'shoe', 'sock']);
  });

  it('six pièces par page, l’origine d’abord, celle qu’on porte marquée', () => {
    const p = wardrobePanel(state());
    expect(p.pieces).toHaveLength(6);
    expect(p.pieces[0]).toMatchObject({ id: undefined, name: 'Origine', worn: false });
    expect(p.pieces[2]).toMatchObject({ id: jerseys[1]!.id, worn: true, badge: 'Porté' });
    expect(p.pager).toEqual({ page: 0, pages: 2 });
    expect(wardrobePanel(state({ page: 1 })).pieces).toHaveLength(2);
  });

  it('une page trop loin revient à la dernière', () => {
    expect(wardrobePanel(state({ page: 9 })).pager).toEqual({ page: 1, pages: 2 });
  });

  it('un niveau en attente : le bouton doré ; en choix, les trois offres, celle essayée marquée', () => {
    const offer = PIECES.slice(20, 23);
    const pending = { count: 2, level: 3, offer };
    expect(wardrobePanel(state({ content: content({ pending }) })).choose).toBe('2 pièces à choisir ›');
    const p = wardrobePanel(state({ mode: 'choice', trying: offer[1]!.id, content: content({ pending }) }));
    expect(p.title).toBe('Niveau 3');
    expect(p.offers!.map((o) => o.trying)).toEqual([false, true, false]);
    expect(p.after).toBe('Encore 1 pièce à choisir après celle-ci.');
  });
});
