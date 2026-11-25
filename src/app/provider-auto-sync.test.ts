import { describe, expect, it, vi } from 'vitest';
import { ProviderAutoSync } from './provider-auto-sync';
import type { ProviderSyncResult } from './provider-sync';

const result = (over: Partial<ProviderSyncResult> = {}): ProviderSyncResult => ({ created: 0, updated: 0, unchanged: 0, skipped: 0, errors: [], startDate: '2026-11-24', endDate: '2026-12-07', ...over });

function setup(over: Partial<ConstructorParameters<typeof ProviderAutoSync>[0]> = {}) {
  const log = vi.fn();
  const onChanged = vi.fn();
  const sync = vi.fn(async () => result({ created: 1 }));
  const auto = new ProviderAutoSync({ label: 'TrainingPeaks', isSignedIn: () => true, isConnected: async () => true, sync, onChanged, log, ...over });
  return { auto, log, onChanged, sync };
}

describe('ProviderAutoSync', () => {
  it('ne fait rien sans compte Ma Moulinette', async () => {
    const s = setup({ isSignedIn: () => false });
    await s.auto.run();
    expect(s.sync).not.toHaveBeenCalled();
  });

  it('ne synchronise pas un fournisseur non connecté', async () => {
    const s = setup({ isConnected: async () => false });
    await s.auto.run();
    expect(s.sync).not.toHaveBeenCalled();
  });

  it('prévient quand des séances changent et journalise le bilan', async () => {
    const s = setup();
    await s.auto.run();
    expect(s.onChanged).toHaveBeenCalledOnce();
    expect(s.log).toHaveBeenCalledWith('TrainingPeaks : 1 créée(s), 0 mise(s) à jour, 0 inchangée(s), 0 ignorée(s).');
  });

  it('ne prévient pas quand rien ne change', async () => {
    const s = setup({ sync: async () => result({ unchanged: 3 }) });
    await s.auto.run();
    expect(s.onChanged).not.toHaveBeenCalled();
  });

  it('partage une synchronisation déjà en cours', async () => {
    const s = setup();
    await Promise.all([s.auto.run(), s.auto.run()]);
    expect(s.sync).toHaveBeenCalledOnce();
    await s.auto.run();
    expect(s.sync).toHaveBeenCalledTimes(2);
  });

  it('journalise l’échec au lieu de le lever, et permet de réessayer', async () => {
    const sync = vi.fn().mockRejectedValueOnce(new Error('réseau')).mockResolvedValueOnce(result());
    const s = setup({ sync });
    await expect(s.auto.run()).resolves.toBeUndefined();
    expect(s.log).toHaveBeenCalledWith('Synchronisation TrainingPeaks impossible : réseau');
    await s.auto.run();
    expect(sync).toHaveBeenCalledTimes(2);
  });
});
