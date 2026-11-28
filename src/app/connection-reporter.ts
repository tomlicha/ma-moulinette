import type { DeviceRole } from '../infra/sensors/device-registry';
import type { ConnectionState } from '../infra/sensors/types';

/** Détail publié quand le sélecteur Bluetooth est fermé sans choisir (voir `GattDevice.connect`). */
const CANCELLED = 'aucun appareil choisi';

/**
 * Envoie le journal à l'issue de chaque tentative de connexion (réussite, échec, sélecteur fermé), erreur ou pas : sans
 * cela, un appareil absent de la liste ou une reconnexion réussie ne laissent aucune trace côté serveur.
 */
export class ConnectionReporter {
  private readonly trying = new Set<DeviceRole>();
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** `delayMs` : le temps que les lignes qui suivent l'issue (identification, commandes) rejoignent le rapport. */
  constructor(
    private readonly flush: (reason: string) => void,
    private readonly delayMs = 5_000,
  ) {}

  observe(role: DeviceRole, state: ConnectionState, detail?: string): void {
    if (state === 'connecting') {
      this.trying.add(role);
      return;
    }
    if (!this.trying.delete(role)) return;
    const outcome = state === 'connected' ? 'ok' : state === 'error' ? 'error' : detail === CANCELLED ? 'cancelled' : undefined;
    if (!outcome) return; // déconnexion voulue
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(`connect-${role}-${outcome}`), this.delayMs);
  }
}
