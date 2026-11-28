import { describe, expect, it, vi } from 'vitest';
import type { ConnectionState } from '../infra/sensors/types';
import { classify } from '../infra/telemetry/log-buffer';
import { DropDiagnostics } from './drop-diagnostics';

function setup() {
  const state = { now: 0, hidden: false, hr: 'connected' as ConnectionState, command: undefined as { label: string; at: number } | undefined };
  const log = vi.fn();
  const diagnostics = new DropDiagnostics({
    now: () => state.now,
    lastCommand: () => state.command,
    hidden: () => state.hidden,
    heartRate: () => state.hr,
    log,
  });
  return { state, log, diagnostics };
}

describe('DropDiagnostics', () => {
  it('dit ce qui se passait à la coupure', () => {
    const { state, log, diagnostics } = setup();
    diagnostics.trainerState('connected');
    state.now = 1_000;
    diagnostics.measurement({ t: 0, powerW: 182.4, cadenceRpm: 88 });
    state.command = { label: 'pente 2.5 %', at: 500 };
    state.now = 3_000;
    diagnostics.measurement({ t: 0, speedKmh: 30 });
    state.now = 4_000;
    diagnostics.trainerState('connecting');
    expect(log.mock.calls).toEqual([
      ['coupure du trainer : dernière trame il y a 1.0 s, 182 W (il y a 3.0 s), 88 tr/min (il y a 3.0 s), dernière commande « pente 2.5 % » il y a 3.5 s, page visible, cardio connected', 'info'],
    ]);
  });

  it('une seule ligne par coupure, et les valeurs d’avant sont oubliées à la reconnexion', () => {
    const { state, log, diagnostics } = setup();
    diagnostics.trainerState('connected');
    diagnostics.measurement({ t: 0, powerW: 100 });
    diagnostics.trainerState('connecting');
    diagnostics.trainerState('connecting');
    diagnostics.trainerState('error');
    expect(log).toHaveBeenCalledTimes(1);
    state.hidden = true;
    state.hr = 'disconnected';
    diagnostics.trainerState('connected');
    diagnostics.trainerState('error');
    expect(log.mock.calls[1]![0]).toBe('coupure du trainer : dernière trame jamais reçue, W jamais reçus, tr/min jamais reçus, aucune commande envoyée, page cachée, cardio disconnected');
  });

  it('le cardio seul ne compte pas comme une trame du trainer', () => {
    const { log, diagnostics } = setup();
    diagnostics.trainerState('connected');
    diagnostics.measurement({ t: 0, heartRateBpm: 140 });
    diagnostics.trainerState('connecting');
    expect(log.mock.calls[0]![0]).toContain('dernière trame jamais reçue');
  });

  it('rien pour une déconnexion voulue ni pour une première connexion ratée', () => {
    const { log, diagnostics } = setup();
    diagnostics.trainerState('connecting');
    diagnostics.trainerState('error');
    diagnostics.trainerState('connected');
    diagnostics.trainerState('disconnected');
    expect(log).not.toHaveBeenCalled();
  });

  it('la ligne n’est pas prise pour une panne par le journal', () => {
    const { log, diagnostics } = setup();
    diagnostics.trainerState('connected');
    diagnostics.trainerState('connecting');
    expect(log.mock.calls[0]![1]).toBe('info');
    expect(classify(log.mock.calls[0]![0] as string)).toBe('info');
  });
});
