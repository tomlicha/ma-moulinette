import { describe, expect, it } from 'vitest';
import { SyncJournal } from '../infra/sync/journal';
import { AccountRemoval } from './account-removal';

function setup(fails: false | string = false, sessionGone = false) {
  const done: string[] = [];
  const removal = new AccountRemoval({
    deleteAccount: async () => {
      if (fails) throw new Error(fails);
      done.push('serveur');
      return { notNotified: [] };
    },
    sessionGone: async () => sessionGone,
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

  it('tient le compte pour effacé quand la réponse s’est perdue mais que la session n’existe plus', async () => {
    const t = setup('réseau coupé', true);
    expect(await t.removal.remove({ eraseDevice: true })).toEqual({ notNotified: [] });
    expect(t.done).toEqual(['libéré', 'effacé', 'relu']);
  });

  it('ne prend pas une session déjà expirée pour un effacement', async () => {
    const t = setup('not_signed_in', true);
    await expect(t.removal.remove({ eraseDevice: true })).rejects.toThrow('not_signed_in');
    expect(t.done).toEqual([]);
  });

  it('ne touche à rien quand le serveur n’a pas effacé le compte', async () => {
    const t = setup('HTTP 500');
    await expect(t.removal.remove({ eraseDevice: true })).rejects.toThrow('HTTP 500');
    t.removal.finish();
    expect(t.done).toEqual([]);
  });

  it('un appareil libéré garde ses données et leurs dates pour le compte suivant', () => {
    const memory = new Map<string, string>();
    const journal = new SyncJournal({ getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v), removeItem: (k) => void memory.delete(k) }, () => 5);
    journal.adopt('ancien', []);
    journal.record('setting', 'ftp', 250);
    journal.release();
    expect(journal.owner).toBeNull();
    expect(journal.rev).toBe(0);
    expect(journal.device).toBeUndefined();
    // Chaque donnée garde sa date, et ce qui restait à envoyer attend le compte suivant.
    expect(journal.stamp('setting', 'ftp')).toBe(5);
    expect(journal.pending()).toHaveLength(1);
  });
});
