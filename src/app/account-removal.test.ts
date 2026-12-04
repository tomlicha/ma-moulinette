import { describe, expect, it } from 'vitest';
import { SyncJournal } from '../infra/sync/journal';
import { AccountRemoval } from './account-removal';

function setup(fails = false) {
  const done: string[] = [];
  const removal = new AccountRemoval({
    deleteAccount: async () => {
      if (fails) throw new Error('HTTP 500');
      done.push('serveur');
      return { notNotified: [] };
    },
    releaseDevice: () => done.push('libéré'),
    refresh: async () => void done.push('relu'),
    wipeDevice: () => done.push('effacé'),
    reload: () => done.push('rechargé'),
    log: () => undefined,
  });
  return { removal, done };
}

describe('suppression du compte depuis l’application', () => {
  it('libère l’appareil avant de relire le compte, et garde ses données', async () => {
    const t = setup();
    await t.removal.remove({ eraseDevice: false });
    t.removal.finish();
    expect(t.done).toEqual(['serveur', 'libéré', 'relu']);
  });

  it('efface l’appareil si le coureur le demande, puis repart à neuf à la fermeture', async () => {
    const t = setup();
    await t.removal.remove({ eraseDevice: true });
    expect(t.done).toEqual(['serveur', 'libéré', 'effacé', 'relu']);
    t.removal.finish();
    expect(t.done.slice(4)).toEqual(['effacé', 'rechargé']);
  });

  it('ne touche à rien quand le serveur n’a pas effacé le compte', async () => {
    const t = setup(true);
    await expect(t.removal.remove({ eraseDevice: true })).rejects.toThrow('HTTP 500');
    t.removal.finish();
    expect(t.done).toEqual([]);
  });

  it('un appareil libéré donne ses données au compte suivant au lieu de les perdre', () => {
    const memory = new Map<string, string>();
    const journal = new SyncJournal({ getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v), removeItem: (k) => void memory.delete(k) }, () => 5);
    journal.adopt('ancien', []);
    journal.record('setting', 'ftp', 250);
    journal.release();
    expect(journal.owner).toBeNull();
    expect(journal.rev).toBe(0);
    expect(journal.pending()).toEqual([]);
  });
});
