import { describe, expect, it } from 'vitest';
import type { SavedWorkout } from '../domain/workout/library';
import { TodayChoice } from './today-choice';

const planned = (id: string, day: string, sport: 'ride' | 'run' = 'ride'): SavedWorkout => ({
  id,
  name: id,
  blocks: [],
  updatedAt: 0,
  sport,
  source: { provider: 'intervals', externalId: id, scheduledAt: day },
});

function setup(stored?: string) {
  const data = new Map<string, string>(stored === undefined ? [] : [[TodayChoice.KEY, stored]]);
  const world = { today: '2026-12-24', current: '', busy: false, selected: [] as string[] };
  const sessions = [planned('jour', '2026-12-24'), planned('lendemain', '2026-12-25'), planned('course', '2026-12-24', 'run')];
  const make = () =>
    new TodayChoice({
      store: { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) },
      sessions: () => sessions,
      resolves: (v) => v.startsWith('sample:') || sessions.some((s) => `lib:${s.id}` === v),
      today: () => world.today,
      current: () => world.current,
      busy: () => world.busy,
      select: (v) => {
        world.current = v;
        world.selected.push(v);
      },
    });
  return { world, make, choice: make() };
}

describe('TodayChoice', () => {
  it('choisit la séance du jour, une seule fois', () => {
    const s = setup();
    s.choice.apply('ride');
    s.choice.apply('ride');
    expect(s.world.selected).toEqual(['lib:jour']);
  });

  it('garde la sortie libre choisie à la main après un rechargement, jusqu’au lendemain', () => {
    const s = setup();
    s.choice.keep('ride', '');
    const reloaded = s.make();
    reloaded.apply('ride');
    expect(s.world.current).toBe('');
    expect(s.world.selected).toEqual([]);
    s.world.today = '2026-12-25';
    reloaded.apply('ride');
    expect(s.world.current).toBe('lib:lendemain');
  });

  it('ne change rien tant que le cycliste est occupé (sortie, groupe, écran Sortie)', () => {
    const s = setup();
    s.world.busy = true;
    s.choice.apply('ride');
    expect(s.world.selected).toEqual([]);
  });

  it('garde un choix par sport', () => {
    const s = setup();
    s.choice.keep('ride', '');
    s.choice.apply('run');
    expect(s.world.current).toBe('lib:course');
  });

  it('revient à la règle quand la séance gardée est faite', () => {
    const s = setup();
    s.choice.keep('ride', 'sample:sweet-spot');
    s.choice.apply('ride');
    expect(s.world.current).toBe('sample:sweet-spot');
    s.choice.forget('sample:sweet-spot');
    s.choice.apply('ride');
    expect(s.world.current).toBe('lib:jour');
  });

  it.each(['{oups', '42', 'null', '{"ride":{"value":1}}'])('ignore un enregistrement illisible : %s', (stored) => {
    const s = setup(stored);
    s.choice.apply('ride');
    expect(s.world.current).toBe('lib:jour');
    s.choice.keep('ride', '');
    s.world.current = 'lib:jour';
    s.choice.apply('ride');
    expect(s.world.current).toBe('');
  });
});
