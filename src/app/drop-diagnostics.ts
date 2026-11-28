import type { ConnectionState, Measurement } from '../infra/sensors/types';
import type { LogFn } from '../shared/util/log';

export interface DropDiagnosticsDeps {
  now: () => number;
  /** La dernière commande envoyée au trainer, et quand (même horloge que `now`). */
  lastCommand: () => { label: string; at: number } | undefined;
  /** La page est cachée (autre onglet, fenêtre réduite, écran en veille). */
  hidden: () => boolean;
  heartRate: () => ConnectionState;
  log: LogFn;
}

interface Stamped {
  value: number;
  at: number;
}

/**
 * Ce qui se passait quand la liaison avec le trainer a coupé, en une ligne du journal : pédalait-on, depuis quand le
 * trainer se taisait, quelle commande il venait de recevoir, la page était-elle visible, la ceinture tenait-elle. De quoi
 * distinguer un trainer qui s'endort d'une coupure venue de l'ordinateur. Observe seulement, ne change rien.
 */
export class DropDiagnostics {
  private connected = false;
  private power?: Stamped;
  private cadence?: Stamped;
  /** Dernière trame du trainer, quel que soit le champ. */
  private heardAt?: number;

  constructor(private readonly deps: DropDiagnosticsDeps) {}

  measurement(m: Measurement): void {
    // Le cardio seul peut venir de la ceinture : il ne prouve pas que le trainer parle encore.
    if (m.powerW === undefined && m.cadenceRpm === undefined && m.speedKmh === undefined) return;
    const at = this.deps.now();
    this.heardAt = at;
    if (m.powerW !== undefined) this.power = { value: m.powerW, at };
    if (m.cadenceRpm !== undefined) this.cadence = { value: m.cadenceRpm, at };
  }

  trainerState(state: ConnectionState): void {
    const lost = this.connected && (state === 'connecting' || state === 'error');
    this.connected = state === 'connected';
    if (lost) this.deps.log(this.describe(), 'info');
    // Nouvelle liaison : les valeurs d'avant ne la concernent pas.
    if (this.connected) this.power = this.cadence = this.heardAt = undefined;
  }

  private describe(): string {
    const ago = (at: number) => `il y a ${((this.deps.now() - at) / 1000).toFixed(1)} s`;
    const value = (v: Stamped | undefined, unit: string) => (v ? `${Math.round(v.value)} ${unit} (${ago(v.at)})` : `${unit} jamais reçus`);
    const command = this.deps.lastCommand();
    return [
      `coupure du trainer : dernière trame ${this.heardAt === undefined ? 'jamais reçue' : ago(this.heardAt)}`,
      value(this.power, 'W'),
      value(this.cadence, 'tr/min'),
      command ? `dernière commande « ${command.label} » ${ago(command.at)}` : 'aucune commande envoyée',
      `page ${this.deps.hidden() ? 'cachée' : 'visible'}`,
      `cardio ${this.deps.heartRate()}`,
    ].join(', ');
  }
}
