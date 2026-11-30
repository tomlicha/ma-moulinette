import { describe, expect, it, vi } from 'vitest';
import { classify } from '../infra/telemetry/log-buffer';
import { PowerLossDiagnostics } from './power-loss-diagnostics';

function setup() {
  const state = { now: 0, riding: true };
  const log = vi.fn();
  const report = vi.fn();
  const diagnostics = new PowerLossDiagnostics({
    now: () => state.now,
    trainerConnected: () => true,
    riding: () => state.riding,
    lastCommand: () => ({ label: 'ERG 200 W', at: 0 }),
    hidden: () => false,
    log,
    report,
  });
  /** `seconds` secondes, une trame et une mesure par seconde (aucune si `m` est absent). */
  const run = (seconds: number, m?: { powerW?: number; cadenceRpm?: number }) => {
    for (let i = 0; i < seconds; i++) {
      state.now += 1000;
      if (m) {
        diagnostics.frame('Cycling Power', Uint8Array.from([0x20, 0x00, m.powerW ?? 0, 0x00]));
        diagnostics.measurement({ t: state.now, ...m });
      }
      diagnostics.check();
    }
  };
  return { state, log, report, diagnostics, run };
}

describe('PowerLossDiagnostics', () => {
  it('signale 0 W en pédalant après 10 s, une seule fois, avec les trames', () => {
    const { log, run } = setup();
    run(5, { powerW: 180, cadenceRpm: 85 });
    run(10, { powerW: 0, cadenceRpm: 80 });
    expect(log).not.toHaveBeenCalled();
    run(20, { powerW: 0, cadenceRpm: 80 });
    expect(log).toHaveBeenCalledTimes(1);
    const [line, level] = log.mock.calls[0]!;
    expect(level).toBe('error');
    expect(line).toMatch(/^puissance perdue : 0 W depuis 10\.0 s .*80 tr\/min.*« ERG 200 W ».*page visible, trames : Cycling Power \[20 00 00 00\]/);
  });

  it('dit quand la puissance revient, et envoie le journal', () => {
    const { log, report, run } = setup();
    run(1, { powerW: 180, cadenceRpm: 85 });
    run(15, { powerW: 0, cadenceRpm: 80 });
    run(1, { powerW: 150, cadenceRpm: 80 });
    expect(log.mock.calls.at(-1)).toEqual([expect.stringMatching(/^puissance revenue après .* : 150 W$/), 'info']);
    expect(classify(log.mock.calls.at(-1)![0])).toBe('info');
    expect(report).toHaveBeenCalledWith('puissance revenue');
  });

  it('ne dit rien à l’arrêt, ni pour un à-coup', () => {
    const { log, run } = setup();
    run(1, { powerW: 180, cadenceRpm: 85 });
    run(30, { powerW: 0, cadenceRpm: 0 });
    run(30, { powerW: 0 });
    run(8, { powerW: 0, cadenceRpm: 80 });
    run(1, { powerW: 120, cadenceRpm: 80 });
    run(8, { powerW: 0, cadenceRpm: 80 });
    expect(log).not.toHaveBeenCalled();
  });

  it('signale un trainer connecté devenu muet en pleine sortie, pas hors sortie', () => {
    const { state, log, run } = setup();
    run(1, { powerW: 180 });
    state.riding = false;
    run(30);
    expect(log).not.toHaveBeenCalled();
    state.riding = true;
    run(1);
    expect(log.mock.calls[0]![0]).toMatch(/plus aucune puissance du trainer depuis 3/);
  });

  it('oublie tout quand la liaison change, et s’arrête après trois épisodes', () => {
    const { log, diagnostics, run } = setup();
    for (let i = 0; i < 5; i++) {
      diagnostics.reset();
      run(1, { powerW: 180, cadenceRpm: 85 });
      run(15, { powerW: 0, cadenceRpm: 80 });
    }
    expect(log).toHaveBeenCalledTimes(3);
  });
});
