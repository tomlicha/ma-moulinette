import { describe, expect, it, vi } from 'vitest';
import { blocksToWorkout } from '../domain/workout/blocks';
import { GarminSender, type GarminPort } from './garmin-send';

const workout = blocksToWorkout('Seuil', 'Deux fois vingt', [{ type: 'steady', durationS: 1200, power: 0.95 }]);

function setup(o: { ftp?: number; send?: GarminPort['send'] } = {}) {
  const port: GarminPort = {
    status: vi.fn(async () => ({ configured: true, connected: true, canSend: true })),
    send: o.send ?? vi.fn(async (input) => ({ workoutId: 1, ...(input.date ? { date: input.date } : {}) })),
  };
  const log = vi.fn();
  return { port, log, sender: new GarminSender({ port, ftp: () => o.ftp ?? 200, log }) };
}

describe('GarminSender', () => {
  it('montre avant l’envoi ce que Garmin changera', () => {
    const ramp = blocksToWorkout('R', undefined, [{ type: 'ramp', durationS: 300, from: 0.5, to: 1 }]);
    const preview = setup().sender.preview(ramp);
    expect(preview.ok && preview.notes.join(' ')).toMatch(/rampe/);
  });

  it('dit tout de suite pourquoi une séance ne partira pas', () => {
    const w = blocksToWorkout('Trop', undefined, Array.from({ length: 101 }, (_, i) => ({ type: 'steady' as const, durationS: 60, power: 0.5 + i / 1000 })));
    const preview = setup().sender.preview(w);
    expect(preview).toMatchObject({ ok: false });
    expect(!preview.ok && preview.message).toMatch(/100 étapes/);
  });

  it('refuse d’envoyer, sans appeler le réseau, une séance que Garmin ne prendrait pas', async () => {
    const s = setup({ ftp: 0 });
    await expect(s.sender.send(workout)).rejects.toThrow(/FTP/);
    expect(s.port.send).not.toHaveBeenCalled();
  });

  it('envoie la séance avec la FTP du cycliste et la date choisie, sans messages', async () => {
    const s = setup();
    const withMessage = { ...workout, messages: [{ atS: 0, text: 'Allez', durationS: 5 }], warnings: ['x'] };
    expect(await s.sender.send(withMessage, '2026-12-01')).toEqual({ date: '2026-12-01' });
    expect(s.port.send).toHaveBeenCalledWith({ workout: expect.objectContaining({ name: 'Seuil', messages: [], warnings: [] }), ftpW: 200, date: '2026-12-01' });
    expect(s.log).toHaveBeenCalledWith(expect.stringContaining('Seuil'));
  });

  it('envoie sans date quand le cycliste n’en choisit pas', async () => {
    const s = setup();
    expect(await s.sender.send(workout)).toEqual({});
    expect(vi.mocked(s.port.send).mock.calls[0]![0]).not.toHaveProperty('date');
  });

  it('borne le nom et la description comme le serveur', async () => {
    const s = setup();
    await s.sender.send({ ...workout, name: 'N'.repeat(200), description: 'D'.repeat(900) });
    const sent = vi.mocked(s.port.send).mock.calls[0]![0].workout;
    expect(sent.name).toHaveLength(80);
    expect(sent.description).toHaveLength(400);
  });

  it('laisse remonter l’échec de l’envoi sans le journaliser comme un succès', async () => {
    const s = setup({ send: async () => { throw new Error('Garmin Connect ne répond pas'); } });
    await expect(s.sender.send(workout)).rejects.toThrow('ne répond pas');
    expect(s.log).not.toHaveBeenCalled();
  });

  it('relaie l’état de la connexion', async () => {
    expect(await setup().sender.status()).toEqual({ configured: true, connected: true, canSend: true });
  });
});
