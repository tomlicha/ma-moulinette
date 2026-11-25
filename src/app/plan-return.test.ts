import { describe, expect, it, vi } from 'vitest';
import { PlanReturn, type EncodedRide, type PlanReturnState } from './plan-return';

const start = new Date(2026, 10, 25, 18, 0).getTime();
const ride: EncodedRide = { bytes: new Uint8Array([1, 2, 3]), startMs: start, fileName: 'ma-moulinette-20261125-1800.fit' };
const TP = { provider: 'trainingpeaks' as const, externalId: '11', scheduledAt: '2026-11-25' };

function setup(send = vi.fn(async () => ({ attached: true })), encode = vi.fn(async () => ride as EncodedRide | undefined)) {
  const r = new PlanReturn({ send, encode, log: () => {} });
  const states: PlanReturnState['kind'][] = [];
  r.on('state', (s) => states.push(s.kind));
  return { r, send, encode, states };
}

describe('renvoi de la sortie à la plateforme de la séance', () => {
  it('envoie seul une séance planifiée menée au bout, posée sur la séance le jour prévu', async () => {
    const { r, send, states } = setup();
    r.track(TP);
    await r.finish(true);
    expect(send).toHaveBeenCalledWith('trainingpeaks', { bytes: ride.bytes, fileName: ride.fileName, workoutDay: '2026-11-25', workoutKey: '11' });
    expect(r.state).toEqual({ kind: 'sent', provider: 'trainingpeaks', attached: true });
    expect(states).toEqual(['none', 'sending', 'sent']);
  });

  it('propose l’envoi d’une séance arrêtée avant la fin, et l’envoie sur un geste', async () => {
    const { r, send } = setup();
    r.track({ provider: 'final-surge', externalId: 'k1', scheduledAt: '2026-11-25' });
    await r.finish(false);
    expect(r.state).toEqual({ kind: 'offer', provider: 'final-surge' });
    expect(send).not.toHaveBeenCalled();
    await r.send();
    expect(send).toHaveBeenCalledOnce();
    expect(r.state.kind).toBe('sent');
  });

  it('ne fait rien pour une séance qui ne vient d’aucune plateforme', async () => {
    const { r, send, encode } = setup();
    r.track(undefined);
    await r.finish(true);
    await r.send();
    expect(encode).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(r.state.kind).toBe('none');
  });

  it('ne renvoie pas une séance intervals.icu : sa sortie y part par le récapitulatif', async () => {
    const { r, send, encode } = setup();
    r.track({ provider: 'intervals', externalId: '5', scheduledAt: '2026-11-25' });
    await r.finish(true);
    await r.send();
    expect(encode).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(r.state.kind).toBe('none');
  });

  it('ne renvoie pas deux fois la même séance', async () => {
    const { r, send } = setup();
    r.track(TP);
    await r.finish(true);
    await r.finish(false); // la sortie reprise puis arrêtée à nouveau
    await r.send();
    expect(send).toHaveBeenCalledOnce();
  });

  it('garde la sortie après un refus et la renvoie au nouvel essai', async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error('TrainingPeaks a refusé la connexion : reconnecte ton compte.')).mockResolvedValue({ attached: false });
    const { r } = setup(send);
    r.track(TP);
    await r.finish(true);
    expect(r.state).toEqual({ kind: 'error', provider: 'trainingpeaks', message: 'TrainingPeaks a refusé la connexion : reconnecte ton compte.' });
    await r.send();
    expect(send).toHaveBeenCalledTimes(2);
    expect(r.state).toEqual({ kind: 'sent', provider: 'trainingpeaks', attached: false });
  });

  it('n’envoie rien quand il n’y a pas de sortie enregistrée', async () => {
    const { r, send } = setup(undefined, vi.fn(async () => undefined));
    r.track(TP);
    await r.finish(true);
    expect(send).not.toHaveBeenCalled();
    expect(r.state.kind).toBe('none');
  });

  it('une nouvelle séance repart de zéro', async () => {
    const { r, send } = setup();
    r.track(TP);
    await r.finish(true);
    r.track(TP);
    await r.finish(true);
    expect(send).toHaveBeenCalledTimes(2);
  });
});
