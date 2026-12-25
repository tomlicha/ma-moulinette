import { describe, expect, it } from 'vitest';
import type { Look } from '../domain/progress/wardrobe/look';
import type { Wardrobe } from '../domain/progress/wardrobe/saved';
import { LookAnnouncer } from './look-announcer';

const wardrobe: Wardrobe = { choices: {}, outfit: { jersey: 'jersey-corail' }, runOutfit: { jersey: 'jersey-prairie' } };

function setup() {
  const state = { sport: 'bike' as 'bike' | 'run', riding: false, running: false, workout: false, group: false };
  const sent: Look[] = [];
  const announcer = new LookAnnouncer({
    wardrobe: () => wardrobe,
    garageSport: () => state.sport,
    riding: () => state.riding,
    running: () => state.running,
    workout: () => state.workout,
    group: () => state.group,
    send: (l) => sent.push(l),
  });
  const check = () => (announcer.check(), sent.at(-1)!);
  return { state, check };
}

describe('LookAnnouncer', () => {
  it('au garage : à l’arrêt, avec la tenue du sport montré', () => {
    const { state, check } = setup();
    expect(check()).toEqual({ sport: 'bike', outfit: { jersey: 'jersey-corail' }, activity: 'idle' });
    state.sport = 'run';
    expect(check()).toEqual({ sport: 'run', outfit: { jersey: 'jersey-prairie' }, activity: 'idle' });
  });

  it('pendant une sortie à vélo : à vélo, même garage en course', () => {
    const { state, check } = setup();
    Object.assign(state, { sport: 'run', riding: true });
    expect(check()).toMatchObject({ sport: 'bike', activity: 'free' });
    state.workout = true;
    expect(check().activity).toBe('workout');
    state.group = true;
    expect(check().activity).toBe('group');
  });

  it('en course : à pied, quel que soit le reste', () => {
    const { state, check } = setup();
    Object.assign(state, { running: true, workout: true });
    expect(check()).toMatchObject({ sport: 'run', activity: 'run' });
  });
});
