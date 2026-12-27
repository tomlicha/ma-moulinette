import './meter-card.css';
import type { MeterSide } from '../../domain/balance/balance';
import { byId } from '../shared/dom';
import type { MeterCard } from './meter-card-model';

export interface MeterCardActions {
  setSide(side: MeterSide): void;
  zero(): void;
  later(): void;
}

/** La carte du capteur de puissance, sur la route : elle affiche (`meterCard`) et rapporte la réponse. */
export class MeterCardView {
  private readonly card = byId<HTMLDivElement>('meter-card');
  private readonly sides = byId<HTMLDivElement>('meter-card-sides');
  private readonly go = byId<HTMLButtonElement>('meter-zero-go');
  private readonly later = byId<HTMLButtonElement>('meter-card-later');

  constructor(actions: MeterCardActions) {
    for (const b of this.sides.querySelectorAll<HTMLButtonElement>('button')) b.addEventListener('click', () => actions.setSide(b.dataset.side as MeterSide));
    this.go.addEventListener('click', () => actions.zero());
    this.later.addEventListener('click', () => actions.later());
  }

  render(c: MeterCard | undefined): void {
    this.card.hidden = !c;
    if (!c) return;
    byId('meter-card-title').textContent = c.title;
    byId('meter-card-text').textContent = c.text;
    this.sides.hidden = !c.sides;
    this.go.hidden = !c.go;
    this.go.textContent = c.go ?? '';
    this.later.hidden = !c.later;
    this.later.textContent = c.later ?? '';
  }
}
