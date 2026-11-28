import { describe, expect, it, vi } from 'vitest';
import { SensorHub } from './hub';
import type { TrainerAdapter } from './types';

describe('SensorHub : dernière commande', () => {
  it('retient la consigne envoyée et son heure, rien sans trainer', async () => {
    let now = 0;
    const hub = new SensorHub(() => now);
    await expect(hub.setTargetPower(100)).rejects.toThrow('Aucun trainer');
    expect(hub.lastCommand).toBeUndefined();
    const trainer = { on: vi.fn(), setTargetPower: vi.fn(async () => {}), setSimulation: vi.fn(async () => {}) } as unknown as TrainerAdapter;
    hub.attachTrainer(trainer);
    now = 10;
    await hub.setTargetPower(200);
    expect(hub.lastCommand).toEqual({ label: 'ERG 200 W', at: 10 });
    now = 20;
    await hub.setSimulation({ gradePct: 2.46 });
    expect(hub.lastCommand).toEqual({ label: 'pente 2.5 %', at: 20 });
  });
});