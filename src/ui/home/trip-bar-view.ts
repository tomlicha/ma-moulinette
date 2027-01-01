import { tr } from '../../shared/i18n/tr';
import type { NextStep } from '../../domain/garage/next-step';
import { setBlocked } from '../shared/blocked';
import { byId } from '../shared/dom';

/** Les trois cases de la barre « ta sortie » du garage. */
export type TripSlot = 'course' | 'workout' | 'device';

/** Ouvre ce que montre une case ; à la fermeture, le focus revient à `from`. */
export type OpenSlot = (slot: TripSlot, from: HTMLElement) => void;

interface SlotText {
  label: string;
  value: string;
  detail: string;
}

/** La case « Séance » : celle qu'on a choisie, ou la sortie libre. */
export function workoutSlot(card: { name: string; line: string } | undefined, today: boolean, run: boolean): SlotText {
  if (!card) return { label: tr('Séance'), value: run ? tr('Course libre') : tr('Sortie libre'), detail: tr('sans consigne') };
  return { label: today ? tr('Aujourd’hui') : tr('Séance'), value: card.name, detail: card.line };
}

/**
 * La barre du bas du garage (docs/design/accueil-garage.md) : parcours, séance, appareil, et le grand bouton qui dit la
 * prochaine étape. Une Vue : elle signale la case touchée.
 */
export class TripBarView {
  readonly ride = byId<HTMLButtonElement>('home-ride');

  constructor(open: OpenSlot) {
    for (const slot of ['course', 'workout', 'device'] as const) {
      const button = byId(`trip-${slot}`);
      button.addEventListener('click', () => open(slot, button));
    }
  }

  show(slot: TripSlot, text: SlotText): void {
    const [label, value, detail] = byId(`trip-${slot}`).querySelectorAll('[data-t]');
    label!.textContent = text.label;
    value!.textContent = text.value;
    detail!.textContent = text.detail;
  }

  /** L'appareil et la prochaine étape ; rien en ancien menu, où « Rouler » dit lui-même ce qui le bloque. */
  showStep(step: NextStep | undefined): void {
    this.ride.dataset.act = step?.act ?? 'start';
    if (!step) return;
    byId('home-ride-label').textContent = step.button;
    setBlocked(this.ride); // le bouton dit lui-même quoi faire
    if (step.act === 'wait') this.ride.setAttribute('aria-disabled', 'true');
    this.show('device', step.device);
    byId('trip-device').toggleAttribute('data-ready', step.device.ready);
  }
}
