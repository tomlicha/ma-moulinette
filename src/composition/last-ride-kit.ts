/** La dernière sortie : sa sauvegarde avec le compte et sa fenêtre sur l'accueil. Chargée à part (composition/last-ride.ts). */
import { LastRideBackup, type BackupAccount } from '../app/last-ride-backup';
import type { Recording } from '../infra/export/recorder';
import { createLastRideApi } from '../infra/net/last-ride';
import { setupLastRide } from '../ui/home/last-ride-view';
import { byId as $ } from '../ui/shared/dom';
import type { Wiring } from './wiring';

export function createLastRideKit(w: Wiring) {
  const backup = new LastRideBackup({ api: createLastRideApi(), store: w.prefs, log: w.log });
  setupLastRide({ backup, exporter: w.exporter, chip: $<HTMLButtonElement>('home-lastride-chip'), entry: $<HTMLButtonElement>('garage-lastride'), dialog: $<HTMLDialogElement>('lastride-dialog') });
  addEventListener('online', () => void backup.flush());
  return {
    account: (account: BackupAccount) => void backup.setAccount(account),
    record: (rec: Recording, names: { name: string; description: string }, outing: number) => void backup.record(rec, names, outing),
  };
}
