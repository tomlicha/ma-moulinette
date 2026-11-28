import { problemFromError, type BluetoothProblem } from '../infra/sensors/ble/bluetooth-problem';
import { TypedEmitter } from '../shared/util/typed-emitter';

/** Ce que le navigateur sait dire de sa radio. `undefined` : il ne sait pas répondre. */
export type AvailabilityProbe = () => Promise<boolean | undefined>;

/**
 * Le Bluetooth du navigateur est-il utilisable ? On le demande au navigateur (`check`, à relancer quand il signale un
 * changement ou quand le coureur revient sur la page) et on écoute les connexions ratées, qui disent parfois pourquoi.
 */
export class BluetoothStatus extends TypedEmitter<{ changed: [problem: BluetoothProblem | undefined] }> {
  private current: BluetoothProblem | undefined;

  constructor(private readonly probe: AvailabilityProbe) {
    super();
  }

  get problem(): BluetoothProblem | undefined {
    return this.current;
  }

  async check(): Promise<void> {
    let available: boolean | undefined;
    try {
      available = await this.probe();
    } catch {
      return; // pas de réponse : on ne change rien
    }
    // Un blocage reconnu à une connexion ratée reste dit tant que la radio n'est pas annoncée disponible.
    if (available === false) this.set(this.current ?? 'off');
    // Disponible : la radio n'est plus éteinte. Un blocage peut tenir quand même, seule une connexion le lève.
    else if (available === true && this.current === 'off') this.set(undefined);
  }

  /** Redit à chaque connexion refusée, même problème : le coureur qui réessaie doit revoir l'explication qu'il a fermée. */
  connectionFailed(message: string): void {
    const problem = problemFromError(message);
    if (!problem) return;
    this.current = problem;
    this.emit('changed', problem);
  }

  connected(): void {
    this.set(undefined);
  }

  private set(problem: BluetoothProblem | undefined): void {
    if (problem === this.current) return;
    this.current = problem;
    this.emit('changed', problem);
  }
}
