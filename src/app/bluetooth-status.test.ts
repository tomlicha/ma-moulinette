import { describe, expect, it, vi } from 'vitest';
import { BluetoothStatus } from './bluetooth-status';

function setup(answer: boolean | undefined) {
  const state = { answer, fails: false };
  const status = new BluetoothStatus(async () => {
    if (state.fails) throw new Error('refus');
    return state.answer;
  });
  const changed = vi.fn();
  status.on('changed', changed);
  return { state, status, changed };
}

describe('BluetoothStatus', () => {
  it('signale une radio indisponible une seule fois, puis son retour', async () => {
    const { state, status, changed } = setup(false);
    await status.check();
    await status.check();
    state.answer = true;
    await status.check();
    expect(changed.mock.calls).toEqual([['off'], [undefined]]);
  });

  it('ne dit rien quand le navigateur ne sait pas répondre', async () => {
    const { state, status, changed } = setup(undefined);
    await status.check();
    state.fails = true;
    await status.check();
    expect(changed).not.toHaveBeenCalled();
  });

  it('retient un blocage appris d’une connexion ratée jusqu’à une connexion réussie', async () => {
    const { state, status } = setup(false);
    status.connectionFailed('Web Bluetooth API globally disabled.');
    await status.check();
    expect(status.problem).toBe('blocked');
    state.answer = true;
    await status.check();
    expect(status.problem).toBe('blocked');
    status.connected();
    expect(status.problem).toBeUndefined();
  });

  it('redit le problème à chaque connexion refusée', () => {
    const { status, changed } = setup(true);
    status.connectionFailed('Web Bluetooth API globally disabled.');
    status.connectionFailed('Web Bluetooth API globally disabled.');
    expect(changed.mock.calls).toEqual([['blocked'], ['blocked']]);
  });

  it('ignore les échecs qui viennent de l’appareil', () => {
    const { status } = setup(true);
    status.connectionFailed('pas de réponse en 20 s');
    expect(status.problem).toBeUndefined();
  });
});
