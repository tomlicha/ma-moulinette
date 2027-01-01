import { tr } from '../../shared/i18n/tr';
import './cog.css';
import './cadence.css';
import './power-meter.css';
import type { SideSetting, Zeroing } from '../../app/power-meter-link';
import type { KnownDevice } from '../../infra/sensors/device-registry';
import type { ConnectionState } from '../../infra/sensors/types';
import { setBlocked } from '../shared/blocked';
import { byId } from '../shared/dom';
import { powerNote, powerRow, powerSummary } from './power-meter-model';

export interface PowerMeterViewModel {
  /** Le home trainer est connecté : on peut proposer d'ajouter un capteur. */
  trainer: boolean;
  state: ConnectionState;
  waiting: boolean;
  name?: string;
  known?: KnownDevice;
  watts?: number;
  sideSetting: SideSetting;
  /** Le capteur n'envoie pas l'équilibre et le coureur n'a pas dit ce qu'il mesure. */
  needsSide: boolean;
  noBalance: boolean;
  canZero: boolean;
  zeroing: Zeroing;
  bluetooth: { available: boolean; hint: string };
  simulator: boolean;
}

export interface PowerMeterViewActions {
  /** `useKnown` : se limiter au dernier capteur connu. */
  connect(useKnown: boolean): void;
  connectSimulator(): void;
  disconnect(): void;
  forget(): void;
  setSide(side: SideSetting): void;
  zero(): void;
}

/**
 * Le capteur de puissance, facultatif : une ligne sur l'affiche du trainer (une invite tant qu'on n'en a pas), et sa
 * fenêtre. Il affiche et demande (`PowerMeterViewActions`).
 */
export class PowerMeterView {
  private readonly row = byId<HTMLButtonElement>('power-row');
  private readonly dialog = byId<HTMLDialogElement>('power-dialog');
  private readonly connect = byId<HTMLButtonElement>('connect-power');
  private readonly other = byId<HTMLButtonElement>('connect-power-other');
  private readonly sim = byId<HTMLButtonElement>('connect-power-sim');
  private readonly zero = byId<HTMLButtonElement>('zero-power');
  private readonly disconnect = byId<HTMLButtonElement>('disconnect-power');
  private readonly forget = byId<HTMLButtonElement>('forget-power');
  private readonly side = byId<HTMLSelectElement>('power-side');
  private model: PowerMeterViewModel | undefined;

  constructor(actions: PowerMeterViewActions) {
    this.row.addEventListener('click', () => this.dialog.showModal());
    this.dialog.querySelector('[data-close]')!.addEventListener('click', () => this.dialog.close());
    this.dialog.addEventListener('click', (e) => e.target === this.dialog && this.dialog.close());
    this.connect.addEventListener('click', () => actions.connect(!!this.model?.known));
    this.other.addEventListener('click', () => actions.connect(false));
    this.sim.addEventListener('click', () => actions.connectSimulator());
    this.zero.addEventListener('click', () => actions.zero());
    this.side.addEventListener('change', () => actions.setSide(this.side.value as SideSetting));
    this.disconnect.addEventListener('click', () => actions.disconnect());
    this.forget.addEventListener('click', () => {
      const known = this.model?.known;
      if (known && confirm(tr('Oublier « {name} » ? Il ne sera plus reconnecté au lancement.', { name: known.name }))) actions.forget();
    });
  }

  render(m: PowerMeterViewModel): void {
    this.model = m;
    const live = m.state === 'connected';
    const busy = live || (m.state === 'connecting' && !m.waiting);
    byId('power-name').textContent = (live ? m.name : (m.known?.name ?? m.name)) ?? tr('Aucun capteur');
    this.connect.textContent = m.known ? tr('Reconnecter') : tr('Chercher un capteur');
    const blocked = !m.bluetooth.available ? m.bluetooth.hint : busy ? tr('Connexion en cours…') : undefined;
    this.connect.hidden = live;
    setBlocked(this.connect, blocked);
    this.other.hidden = !m.known || live;
    setBlocked(this.other, blocked);
    this.sim.hidden = live || !m.simulator;
    this.zero.hidden = !m.canZero;
    this.disconnect.hidden = !live && !m.waiting;
    this.forget.hidden = !m.known || live;
    this.side.value = m.sideSetting;
    this.side.options[0]!.textContent = m.needsSide ? tr('À choisir…') : tr('Automatique');
    byId('power-side-label').textContent = m.needsSide ? tr('Que mesure-t-il ?') : tr('Ton capteur mesure');
    this.side.closest('label')!.toggleAttribute('data-ask', m.needsSide);
    byId('power-note').textContent = powerNote(m);
    this.showWatts(m.watts);
  }

  /** La puissance en direct : dans la fenêtre et sur la ligne du trainer, sans tout redessiner. */
  showWatts(watts: number | undefined): void {
    const m = this.model;
    if (!m) return;
    m.watts = watts;
    const summary = m.needsSide ? tr('Dis quelle jambe il mesure') : powerSummary(m);
    setBlocked(this.zero, m.zeroing.step === 'running' ? tr('Étalonnage en cours…') : (watts ?? 0) > 0 ? tr('Arrête de pédaler pour étalonner.') : undefined);
    const tone = m.state === 'connected' ? 'live' : m.waiting || m.state === 'connecting' ? 'wait' : '';
    byId('power-watts').textContent = m.state === 'connected' && watts !== undefined ? String(Math.round(watts)) : '–';
    const row = powerRow({ trainer: m.trainer, added: !!m.known || m.state === 'connected' || m.state === 'connecting', summary });
    this.row.hidden = !row;
    byId('power-row-title').textContent = row?.title ?? '';
    for (const [id, text] of [['power-row-state', row?.detail ?? ''], ['power-pill', m.state === 'connected' ? tr('Connecté') : summary]] as const) {
      const el = byId(id);
      el.textContent = text;
      el.dataset.tone = tone;
    }
  }
}
