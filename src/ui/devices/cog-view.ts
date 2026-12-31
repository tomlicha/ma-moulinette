import { tr } from '../../shared/i18n/tr';
import './cog.css';
import type { ShiftControllersState } from '../../app/shift-controllers';
import type { GearState } from '../../app/virtual-gearbox';
import { CHAINRING_LIMITS } from '../../domain/sim/virtual-gears';
import { setBlocked } from '../shared/blocked';
import { byId } from '../shared/dom';
import { clickSummary } from './cog-model';

export interface CogViewActions {
  /** Le coureur dit avoir un Zwift Cog. */
  declare(): void;
  /** Il n'en a plus : les vitesses virtuelles s'arrêtent, la manette est oubliée. */
  remove(): void;
  setChainring(teeth: number): void;
  addClick(): void;
  disconnectClick(): void;
  forgetClick(): void;
}

/** Durée pendant laquelle un bouton essayé reste allumé. */
const FLASH_MS = 600;

/**
 * Le Zwift Cog dans le garage : sur l'affiche du trainer, le pignon unique dessiné et la ligne qui résume plateau et
 * manette ; la fenêtre où les régler et essayer la manette ; sans Cog déclaré, rien sur l'affiche : seul un lien discret « J'ai un Zwift Cog » dans la ligne d'état du garage.
 * Il affiche et demande (`CogViewActions`).
 */
export class CogView {
  private readonly card = byId('card-trainer');
  /** Dans la ligne d'état du garage, hors des affiches : un cycliste sans Cog n'a rien d'autre à l'écran. */
  private readonly declareBtn = byId<HTMLButtonElement>('cog-declare');
  private readonly row = byId<HTMLButtonElement>('cog-row');
  private readonly dialog = byId<HTMLDialogElement>('cog-dialog');
  private readonly less = byId<HTMLButtonElement>('cog-ring-less');
  private readonly more = byId<HTMLButtonElement>('cog-ring-more');
  private readonly connect = byId<HTMLButtonElement>('click-connect');
  private readonly disconnect = byId<HTMLButtonElement>('click-disconnect');
  private readonly forget = byId<HTMLButtonElement>('click-forget');
  private chainring: number = CHAINRING_LIMITS.default;

  constructor(
    actions: CogViewActions,
    private readonly bluetooth: boolean,
  ) {
    this.declareBtn.addEventListener('click', () => {
      actions.declare();
      this.dialog.showModal();
    });
    this.row.addEventListener('click', () => this.dialog.showModal());
    this.dialog.querySelector('[data-close]')!.addEventListener('click', () => this.dialog.close());
    this.dialog.addEventListener('click', (e) => e.target === this.dialog && this.dialog.close());
    this.less.addEventListener('click', () => actions.setChainring(this.chainring - 1));
    this.more.addEventListener('click', () => actions.setChainring(this.chainring + 1));
    this.connect.addEventListener('click', () => actions.addClick());
    this.disconnect.addEventListener('click', () => actions.disconnectClick());
    this.forget.addEventListener('click', () => actions.forgetClick());
    byId('cog-remove').addEventListener('click', () => {
      this.dialog.close();
      actions.remove();
    });
  }

  /** La fenêtre est ouverte : un appui sur la manette l'essaie, il ne change pas de vitesse. */
  get trying(): boolean {
    return this.dialog.open;
  }

  /** Allume un instant le bouton que le coureur vient d'essayer. */
  flash(by: 1 | -1): void {
    const button = byId(by > 0 ? 'cog-try-up' : 'cog-try-down');
    button.setAttribute('data-lit', '');
    setTimeout(() => button.removeAttribute('data-lit'), FLASH_MS);
  }

  showGear(state: GearState, chainring: number): void {
    this.chainring = chainring;
    this.declareBtn.hidden = state.enabled;
    this.row.hidden = !state.enabled;
    this.card.toggleAttribute('data-cog', state.enabled);
    byId('cog-row-title').textContent = tr('Zwift Cog · plateau {chainring}', { chainring });
    byId('cog-ring').textContent = String(chainring);
    this.less.disabled = chainring <= CHAINRING_LIMITS.min;
    this.more.disabled = chainring >= CHAINRING_LIMITS.max;
  }

  showClick(s: ShiftControllersState): void {
    const click = clickSummary(s, this.bluetooth);
    const short = byId('cog-row-click');
    short.textContent = click.short;
    short.dataset.tone = click.tone;
    const pill = byId('click-pill');
    pill.textContent = click.pill;
    pill.dataset.tone = click.tone;
    byId('click-status').textContent = click.detail;
    this.connect.textContent = click.connectLabel;
    this.connect.hidden = !s.canAdd;
    setBlocked(this.connect, !this.bluetooth ? tr('Ce navigateur n’a pas le Bluetooth.') : s.connecting ? tr('Recherche de la manette en cours…') : undefined);
    this.disconnect.hidden = !s.connected && !s.connecting && !s.waiting;
    this.forget.hidden = !s.known;
  }
}
