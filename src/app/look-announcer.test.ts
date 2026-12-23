import { describe, expect, it, vi } from 'vitest';
import type { Look, LookSport, Wardrobe } from '../domain/progress/wardrobe/saved';
import { LookAnnouncer } from './look-announcer';

const WARDROBE: Wardrobe = { choices: {}, outfit: { jersey: 'jersey-corail' }, runOutfit: { shoe: 'shoe-ocre' } };

function setup(over: { sport?: LookSport; riding?: boolean } = {}) {
  const state = { wardrobe: WARDROBE, sport: over.sport ?? ('bike' as LookSport), riding: over.riding ?? false };
  const send = vi.fn<(look: Look) => void>();
  const announcer = new LookAnnouncer({ wardrobe: () => state.wardrobe, garageSport: () => state.sport, riding: () => state.riding, send });
  return { announcer, send, state };
}

describe('LookAnnouncer', () => {
  it('garage à vélo : allure bike avec la tenue du vélo', () => {
    const { announcer, send } = setup();
    announcer.check();
    expect(send).toHaveBeenLastCalledWith({ sport: 'bike', outfit: { jersey: 'jersey-corail' } });
  });

  it('garage en course : allure run avec runOutfit', () => {
    const { announcer, send } = setup({ sport: 'run' });
    announcer.check();
    expect(send).toHaveBeenLastCalledWith({ sport: 'run', outfit: { shoe: 'shoe-ocre' } });
  });

  it('pendant une sortie à vélo : bike, même garage en course', () => {
    const { announcer, send } = setup({ sport: 'run', riding: true });
    announcer.check();
    expect(send).toHaveBeenLastCalledWith({ sport: 'bike', outfit: { jersey: 'jersey-corail' } });
  });

  it('relit le sport et le vestiaire à chaque fois', () => {
    const { announcer, send, state } = setup();
    announcer.check();
    state.sport = 'run';
    state.wardrobe = { choices: {}, outfit: {} };
    announcer.check();
    expect(send).toHaveBeenLastCalledWith({ sport: 'run', outfit: {} });
  });
});
