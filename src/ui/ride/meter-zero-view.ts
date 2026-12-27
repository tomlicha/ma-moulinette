import './meter-zero.css';
import type { Zeroing } from '../../app/power-meter-link';
import { ZERO_HOW } from '../devices/power-meter-model';
import { byId } from '../shared/dom';

/** L'invite à étalonner le capteur de puissance, sur la route avant de pédaler : elle affiche et demande. */
export class MeterZeroView {
  private readonly card = byId<HTMLDivElement>('meter-zero');
  private readonly go = byId<HTMLButtonElement>('meter-zero-go');
  private readonly later = byId<HTMLButtonElement>('meter-zero-later');

  constructor(actions: { zero(): void; dismiss(): void }) {
    this.go.addEventListener('click', () => actions.zero());
    this.later.addEventListener('click', () => actions.dismiss());
  }

  render(z: Zeroing): void {
    this.card.hidden = z.step === 'none';
    if (z.step === 'none') return;
    const title = { invite: 'Étalonne ton capteur de puissance', running: 'Étalonnage en cours…', done: 'Capteur étalonné', failed: 'Étalonnage refusé' }[z.step];
    const text = { invite: ZERO_HOW, running: 'Ne touche pas au vélo.', done: 'Tu peux pédaler.', failed: `${z.message}.` }[z.step];
    byId('meter-zero-title').textContent = title;
    byId('meter-zero-text').textContent = text;
    this.go.hidden = z.step === 'running' || z.step === 'done';
    this.go.textContent = z.step === 'failed' ? 'Réessayer' : 'Étalonner';
    this.later.hidden = z.step === 'running';
    this.later.textContent = z.step === 'done' ? 'OK' : 'Plus tard';
  }
}
