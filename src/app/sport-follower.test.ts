import { describe, expect, it } from 'vitest';
import { SportFollower } from './sport-follower';

type State = 'disconnected' | 'connecting' | 'connected' | 'error';

function setup() {
  const states: Record<'trainer' | 'hr' | 'treadmill' | 'footpod', State> = { trainer: 'disconnected', hr: 'disconnected', treadmill: 'disconnected', footpod: 'disconnected' };
  const chosen: string[] = [];
  const lock = { busy: false };
  const follower = new SportFollower({ states: () => states, busy: () => lock.busy, choose: (s) => chosen.push(s) });
  const set = (item: keyof typeof states, state: State) => {
    states[item] = state;
    follower.update();
  };
  return { set, chosen, lock };
}

describe('SportFollower', () => {
  it('passe à vélo quand le home trainer se connecte, à pied quand le tapis ou le capteur de foulée se connecte', () => {
    const { set, chosen } = setup();
    set('trainer', 'connecting');
    set('trainer', 'connected');
    set('treadmill', 'connected');
    set('trainer', 'disconnected');
    set('trainer', 'connected');
    set('footpod', 'connected');
    expect(chosen).toEqual(['bike', 'run', 'bike', 'run']);
  });

  it('ne revient pas sur le choix du coureur tant que rien de neuf ne se connecte', () => {
    const { set, chosen } = setup();
    set('trainer', 'connected');
    set('hr', 'connected');
    set('trainer', 'connected');
    expect(chosen).toEqual(['bike']);
  });

  it('ignore le capteur cardiaque et les déconnexions', () => {
    const { set, chosen } = setup();
    set('hr', 'connected');
    set('treadmill', 'error');
    expect(chosen).toEqual([]);
  });

  it('ne change pas de sport pendant une sortie ou un départ, ni après coup', () => {
    const { set, chosen, lock } = setup();
    lock.busy = true;
    set('footpod', 'connected');
    lock.busy = false;
    set('footpod', 'connected');
    expect(chosen).toEqual([]);
  });
});
