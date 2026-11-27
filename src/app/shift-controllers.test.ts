import { describe, expect, it, vi } from 'vitest';
import type { ConnectionState } from '../infra/sensors/types';
import { ShiftControllers, type ShiftController } from './shift-controllers';

class FakeController implements ShiftController {
  name = 'Zwift Click';
  onShift?: (by: 1 | -1) => void;
  onBattery?: (percent: number) => void;
  disconnected = 0;
  private stateFn: (s: ConnectionState, d?: string) => void = () => {};

  constructor(
    readonly deviceId: string,
    private readonly outcome: 'connected' | 'cancelled' | 'fail' = 'connected',
  ) {}

  on(ev: 'state' | 'log', fn: (...args: never[]) => void) {
    if (ev === 'state') this.stateFn = fn as (s: ConnectionState, d?: string) => void;
  }
  say(s: ConnectionState, detail?: string) {
    this.stateFn(s, detail);
  }
  async connect() {
    this.say('connecting');
    if (this.outcome === 'fail') throw new Error('manette verrouillée');
    if (this.outcome === 'cancelled') this.say('disconnected', 'aucun appareil choisi');
    else this.say('connected');
  }
  async disconnect() {
    this.disconnected++;
  }
}

function setup(...devices: FakeController[]) {
  const shift = vi.fn();
  const connected = vi.fn();
  const queue = [...devices];
  const controllers = new ShiftControllers({ create: () => queue.shift()!, shift, connected, log: () => {} });
  return { controllers, shift, connected };
}

describe('ShiftControllers', () => {
  it('transmet les appuis d’une manette connectée', async () => {
    const a = new FakeController('a');
    const { controllers, shift, connected } = setup(a);
    await controllers.add();
    a.onShift!(1);
    expect(shift).toHaveBeenCalledWith(1);
    expect(connected).toHaveBeenCalledOnce();
    expect(controllers.state()).toMatchObject({ connected: 1, connecting: false, canAdd: true });
  });

  it('en garde deux au plus', async () => {
    const { controllers } = setup(new FakeController('a'), new FakeController('b'), new FakeController('c'));
    await controllers.add();
    await controllers.add();
    await controllers.add();
    expect(controllers.state()).toMatchObject({ connected: 2, canAdd: false });
  });

  it('ne compte pas deux fois la même manette', async () => {
    const again = new FakeController('a');
    const { controllers, shift } = setup(new FakeController('a'), again);
    await controllers.add();
    await controllers.add();
    again.onShift!(1);
    expect(controllers.state().connected).toBe(1);
    expect(shift).not.toHaveBeenCalled();
    expect(again.disconnected).toBe(0);
  });

  it('libère la place quand le sélecteur est fermé', async () => {
    const { controllers } = setup(new FakeController('a', 'cancelled'));
    await controllers.add();
    expect(controllers.state()).toMatchObject({ connected: 0, connecting: false, error: undefined });
  });

  it('dit pourquoi un essai a échoué', async () => {
    const { controllers } = setup(new FakeController('a', 'fail'));
    await controllers.add();
    expect(controllers.state()).toMatchObject({ connected: 0, error: 'manette verrouillée' });
  });

  it('garde la place d’une manette perdue, qui se reconnecte seule', async () => {
    const a = new FakeController('a');
    const { controllers } = setup(a);
    await controllers.add();
    a.say('connecting');
    expect(controllers.state()).toMatchObject({ connected: 0, connecting: true });
    a.say('connected');
    expect(controllers.state().connected).toBe(1);
  });

  it('dit qu’une manette a décroché, ou qu’aucune n’a été choisie', async () => {
    const a = new FakeController('a');
    const queue = [a, new FakeController('b', 'cancelled')];
    const lost = vi.fn();
    const notChosen = vi.fn();
    const controllers = new ShiftControllers({ create: () => queue.shift()!, shift: () => {}, connected: () => {}, lost, notChosen, log: () => {} });
    await controllers.add();
    a.say('connecting');
    expect(lost).toHaveBeenCalledOnce();
    await controllers.add();
    expect(notChosen).toHaveBeenCalledOnce();
  });

  it('annonce la pile la plus basse, et déconnecte tout', async () => {
    const a = new FakeController('a');
    const b = new FakeController('b');
    const { controllers } = setup(a, b);
    await controllers.add();
    await controllers.add();
    a.onBattery!(80);
    b.onBattery!(35);
    expect(controllers.state().battery).toBe(35);
    await controllers.disconnectAll();
    expect([a.disconnected, b.disconnected]).toEqual([1, 1]);
    expect(controllers.state().connected).toBe(0);
  });
});
