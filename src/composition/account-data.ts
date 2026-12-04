/** Branche la fenêtre « Mes données » et la suppression du compte : chargé à sa première ouverture (composition/account.ts). */
import { AccountRemoval } from '../app/account-removal';
import type { AccountSession } from '../app/account-session';
import { fetchAccount } from '../infra/net/account';
import { deleteAccount } from '../infra/net/account-removal';
import { RideLog } from '../infra/storage/ride-log';
import { wipeBrowserStorage } from '../infra/storage/wipe';
import { setupDataDialog } from '../ui/account/data-dialog';
import type { Wiring } from './wiring';

export function composeAccountData(w: Wiring, session: AccountSession): void {
  setupDataDialog({
    removal: new AccountRemoval({
      deleteAccount: () => deleteAccount(),
      sessionGone: async () => (await fetchAccount()).kind === 'signed-out',
      releaseDevice: () => {
        w.syncJournal.release();
        new RideLog(w.prefs).release();
      },
      refresh: () => session.refresh(),
      wipeDevice: wipeBrowserStorage,
      reload: () => location.reload(),
      log: w.log,
    }),
  });
}
