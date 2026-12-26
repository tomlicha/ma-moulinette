import './cog.css';
import './cadence.css';
import type { KnownDevice } from '../../infra/sensors/device-registry';
import type { ConnectionState } from '../../infra/sensors/types';
import { setBlocked } from '../shared/blocked';
import { byId } from '../shared/dom';
import { cadenceSummary } from './cadence-model';

export interface CadenceViewModel {
  state: ConnectionState;
  waiting: boolean;
  name?: string;
  known?: KnownDevice;
  rpm?: number;
  /** Le capteur ne mesure que la roue. */
  speedOnly: boolean;
  bluetooth: { available: boolean; hint: string };
  simulator: boolean;
}

export interface CadenceViewActions {
  /** `useKnown` : se limiter au dernier capteur connu. */
  connect(useKnown: boolean): void;
  connectSimulator(): void;
  disconnect(): void;
  forget(): void;
}

/**
 * Le capteur de cadence, facultatif : un lien discret dans la ligne d'état du garage tant qu'on n'en a pas, puis une
 * ligne sur l'affiche du trainer, et sa fenêtre. Il affiche et demande (`CadenceViewActions`).
 */
export class CadenceView {
  private readonly add = byId<HTMLButtonElement>('cadence-add');
  private readonly row = byId<HTMLButtonElement>('cadence-row');
  private readonly dialog = byId<HTMLDialogElement>('cadence-dialog');
  private readonly connect = byId<HTMLButtonElement>('connect-cadence');
  private readonly other = byId<HTMLButtonElement>('connect-cadence-other');
  private readonly sim = byId<HTMLButtonElement>('connect-cadence-sim');
  private readonly disconnect = byId<HTMLButtonElement>('disconnect-cadence');
  private readonly forget = byId<HTMLButtonElement>('forget-cadence');
  private model: CadenceViewModel | undefined;

  constructor(actions: CadenceViewActions) {
    for (const opener of [this.add, this.row]) opener.addEventListener('click', () => this.dialog.showModal());
    this.dialog.querySelector('[data-close]')!.addEventListener('click', () => this.dialog.close());
    this.dialog.addEventListener('click', (e) => e.target === this.dialog && this.dialog.close());
    this.connect.addEventListener('click', () => actions.connect(!!this.model?.known));
    this.other.addEventListener('click', () => actions.connect(false));
    this.sim.addEventListener('click', () => actions.connectSimulator());
    this.disconnect.addEventListener('click', () => actions.disconnect());
    this.forget.addEventListener('click', () => {
      const known = this.model?.known;
      if (known && confirm(`Oublier « ${known.name} » ? Il ne sera plus reconnecté au lancement.`)) actions.forget();
    });
  }

  render(m: CadenceViewModel): void {
    this.model = m;
    const live = m.state === 'connected';
    const busy = live || (m.state === 'connecting' && !m.waiting);
    const added = !!m.known || live || m.state === 'connecting';
    this.add.hidden = added;
    this.row.hidden = !added;
    byId('cadence-name').textContent = (live ? m.name : (m.known?.name ?? m.name)) ?? 'Aucun capteur';
    this.connect.textContent = m.known ? 'Reconnecter' : 'Chercher un capteur';
    const blocked = !m.bluetooth.available ? m.bluetooth.hint : busy ? 'Connexion en cours…' : undefined;
    this.connect.hidden = live;
    setBlocked(this.connect, blocked);
    this.other.hidden = !m.known || live;
    setBlocked(this.other, blocked);
    this.sim.hidden = live || !m.simulator;
    this.disconnect.hidden = !live && !m.waiting;
    this.forget.hidden = !m.known || live;
    this.showRpm(m.rpm);
  }

  /** La cadence en direct : dans la fenêtre et sur la ligne du trainer, sans tout redessiner. */
  showRpm(rpm: number | undefined): void {
    const m = this.model;
    if (!m) return;
    m.rpm = rpm;
    const summary = cadenceSummary(m);
    // La consigne s'efface dès que la cadence arrive.
    byId('cadence-note').textContent = m.speedOnly
      ? 'Ce capteur est réglé en mode vitesse : il ne donne pas la cadence.'
      : m.state === 'connected' && rpm !== undefined
        ? ''
        : 'Tourne les pédales pour réveiller le capteur.';
    const tone = m.state === 'connected' ? 'live' : m.waiting || m.state === 'connecting' ? 'wait' : '';
    byId('cadence-rpm').textContent = m.state === 'connected' && rpm !== undefined ? String(Math.round(rpm)) : '–';
    for (const [id, text] of [['cadence-row-state', summary], ['cadence-pill', m.state === 'connected' ? 'Connecté' : summary]] as const) {
      const el = byId(id);
      el.textContent = text;
      el.dataset.tone = tone;
    }
  }
}
