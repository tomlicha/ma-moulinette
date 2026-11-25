import { describe, expect, it, vi } from 'vitest';
import { IntervalsSender } from './intervals-send';
import type { Workout } from '../domain/workout/model';

const workout = (over: Partial<Workout> = {}): Workout => ({
  name: 'Seuil', steps: [{ kind: 'steady', durationS: 600, target: { kind: 'ftp', from: 0.95, to: 0.95 } }], messages: [], warnings: ['avertissement de lecture'], ...over,
});
const setup = () => {
  const send = vi.fn(async (input: { workout: Workout; date: string }) => ({ date: input.date }));
  const log = vi.fn();
  return { send, log, sender: new IntervalsSender({ port: { status: async () => ({ configured: true, connected: true }), send }, log }) };
};

describe('IntervalsSender', () => {
  it('montre avant l’envoi ce que intervals.icu changera', () => {
    const { sender } = setup();
    expect(sender.preview(workout())).toEqual({ ok: true, notes: ['Les pourcentages de FTP suivent la FTP réglée dans intervals.icu.'] });
  });

  it('dit qu’une séance vide ne partira pas, sans appeler le serveur', async () => {
    const { sender, send } = setup();
    expect(sender.preview(workout({ steps: [] }))).toMatchObject({ ok: false });
    await expect(sender.send(workout({ steps: [] }), '2026-11-30')).rejects.toThrow(/aucune étape/);
    expect(send).not.toHaveBeenCalled();
  });

  it('envoie la séance bornée, sans messages ni avertissements, et le journalise', async () => {
    const { sender, send, log } = setup();
    const long = 'x'.repeat(500);
    await sender.send(workout({ name: long, description: long, messages: [{ atS: 0, text: 'Go', durationS: 5 }] }), '2026-11-30');
    const sent = send.mock.calls[0]![0];
    expect(sent.date).toBe('2026-11-30');
    expect(sent.workout.name).toHaveLength(80);
    expect(sent.workout.description).toHaveLength(400);
    expect(sent.workout.messages).toEqual([]);
    expect(sent.workout.warnings).toEqual([]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('envoyée pour le 2026-11-30'));
  });
});
