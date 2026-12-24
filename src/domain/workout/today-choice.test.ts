import { describe, expect, it } from 'vitest';
import type { SavedWorkout } from './library';
import { weekDate } from './schedule-labels';
import { defaultChoice, planNotes } from './today-choice';

const TODAY = '2026-12-24';

const workout = (id: string, over: Partial<SavedWorkout> & { day?: string; done?: boolean } = {}): SavedWorkout => {
  const { day, done, ...rest } = over;
  return {
    id,
    name: id,
    blocks: [],
    updatedAt: 0,
    ...(day ? { source: { provider: 'intervals' as const, externalId: id, scheduledAt: day } } : {}),
    ...(done ? { progress: { doneOn: TODAY } } : {}),
    ...rest,
  };
};

const any = () => true;

describe('séance choisie par défaut', () => {
  const list = [
    workout('retard', { day: '2026-12-22' }),
    workout('faite', { day: TODAY, done: true }),
    workout('jour', { day: TODAY }),
    workout('deuxieme', { day: TODAY }),
    workout('course', { day: TODAY, sport: 'run' }),
    workout('libre-de-date'),
  ];

  it('prend la première séance du jour non faite, du sport demandé', () => {
    expect(defaultChoice(list, 'ride', TODAY, undefined, any)).toBe('lib:jour');
    expect(defaultChoice(list, 'run', TODAY, undefined, any)).toBe('lib:course');
  });

  it('reste en sortie libre sans séance du jour, faite ou en retard comprises', () => {
    const none = [workout('retard', { day: '2026-12-22' }), workout('faite', { day: TODAY, done: true }), workout('demain', { day: '2026-12-25' })];
    expect(defaultChoice(none, 'ride', TODAY, undefined, any)).toBe('');
  });

  it('suit le choix fait ce jour, sortie libre comprise', () => {
    expect(defaultChoice(list, 'ride', TODAY, { day: TODAY, value: 'sample:sweet-spot' }, any)).toBe('sample:sweet-spot');
    expect(defaultChoice(list, 'ride', TODAY, { day: TODAY, value: '' }, any)).toBe('');
  });

  it('oublie le choix d’hier et celui d’une séance disparue', () => {
    expect(defaultChoice(list, 'ride', TODAY, { day: '2026-12-23', value: '' }, any)).toBe('lib:jour');
    expect(defaultChoice(list, 'ride', TODAY, { day: TODAY, value: 'lib:supprimee' }, (v) => v !== 'lib:supprimee')).toBe('lib:jour');
  });
});

describe('ce que le tableau dit de l’agenda', () => {
  const list = [
    workout('jour', { day: TODAY }),
    workout('seuil', { day: '2026-12-29', name: 'Seuil' }),
    workout('loin', { day: '2027-01-15' }),
    workout('course', { day: '2026-12-25', sport: 'run' }),
  ];

  it('dit que la séance choisie est celle du jour, et la suivante du même sport', () => {
    expect(planNotes(list, 'ride', TODAY, 'lib:jour')).toEqual({ today: true, next: { day: '2026-12-29', name: 'Seuil' } });
  });

  it('annonce la suivante même en sortie libre, mais jamais celle qu’on a choisie', () => {
    expect(planNotes(list, 'ride', TODAY, '')).toEqual({ today: false, next: { day: '2026-12-29', name: 'Seuil' } });
    expect(planNotes(list, 'ride', TODAY, 'lib:seuil')).toEqual({ today: false, next: undefined });
  });

  it('ne dit pas « aujourd’hui » d’une séance faite, et ne regarde pas au-delà de sept jours', () => {
    const done = [workout('faite', { day: TODAY, done: true }), workout('loin', { day: '2027-01-15' })];
    expect(planNotes(done, 'ride', TODAY, 'lib:faite')).toEqual({ today: false, next: undefined });
  });
});

describe('jour court sans mois', () => {
  it('dit le jour de la semaine et le quantième', () => {
    expect(weekDate('2026-12-29')).toBe('mar. 29');
    expect(weekDate('2027-01-01')).toBe('ven. 1er');
  });
});
