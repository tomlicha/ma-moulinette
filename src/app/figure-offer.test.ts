import { describe, expect, it } from 'vitest';
import { FigureOffer } from './figure-offer';
import type { Figure } from '../shared/figure';
import type { Wardrobe } from '../domain/progress/wardrobe/saved';

const user = (nameConfirmed: boolean) => ({ id: 'u1', displayName: 'Léa M.', nameConfirmed });
const wardrobe = (figure?: Figure): Wardrobe => ({ choices: {}, outfit: {}, ...(figure ? { figure } : {}) });

function offer() {
  const saved: Figure[] = [];
  let dismissed = 0;
  const o = new FigureOffer({ save: (f) => saved.push(f), dismiss: async () => void dismissed++ });
  return { o, saved, dismissed: () => dismissed };
}

describe('FigureOffer.decide', () => {
  it('nom à valider : le choix est dans la fenêtre du nom, proposé ou non', () => {
    const { o } = offer();
    expect(o.decide(user(false), wardrobe(), 'f')).toBe('in-name-dialog');
    expect(o.decide(user(false), wardrobe(), null)).toBe('in-name-dialog');
  });

  it('compte existant : demander seulement si Strava le propose et que rien n’est encore choisi', () => {
    const { o } = offer();
    expect(o.decide(user(true), wardrobe(), 'f')).toBe('ask');
    expect(o.decide(user(true), wardrobe('m'), 'f')).toBe('nothing');
    expect(o.decide(user(true), wardrobe('f'), 'f')).toBe('nothing');
    expect(o.decide(user(true), wardrobe(), null)).toBe('nothing');
  });
});

describe('FigureOffer.answer', () => {
  it('« Essayer » porte le personnage féminin, « Garder le mien » celui d’origine ; la question est close une fois', async () => {
    const a = offer();
    await a.o.answer('f');
    expect(a.saved).toEqual(['f']);
    expect(a.dismissed()).toBe(1);
    const b = offer();
    await b.o.answer('m');
    await b.o.answer('m');
    expect(b.saved).toEqual(['m', 'm']);
    expect(b.dismissed()).toBe(1);
  });

  it('le serveur injoignable n’empêche pas de porter le choix', async () => {
    const saved: Figure[] = [];
    const o = new FigureOffer({ save: (f) => saved.push(f), dismiss: () => Promise.reject(new Error('hors ligne')) });
    await o.answer('f');
    expect(saved).toEqual(['f']);
  });
});
