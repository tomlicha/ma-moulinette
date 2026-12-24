import type { DoorState } from '../../app/garage-door';
import { ACTIVITY_LABEL } from '../../domain/progress/wardrobe/look';
import type { SpotRect } from './garage-spots';

export interface VisitorsActions {
  pick(slot: number): void;
  list(): void;
  close(): void;
}

/** Un nom ne monte pas plus haut : sa pastille reste sous le bandeau. */
const NAME_MIN_PX = 112;

function button(cls: string, text: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

/**
 * Par-dessus la porte, quand on l'a touchée (docs/design/accueil-garage.md) : un bandeau qui dit qui est là, avec la liste
 * « Rouler avec d'autres » et la fermeture, et le nom de chaque ami au-dessus de lui. Une Vue.
 */
export class GarageVisitorsView {
  private readonly bar = document.createElement('div');
  private readonly title = document.createElement('p');
  private readonly list: HTMLButtonElement;
  private readonly names = document.createElement('div');
  private state: DoorState | undefined;

  constructor(host: HTMLElement, private readonly actions: VisitorsActions) {
    this.bar.className = 'garage-door-bar';
    this.title.setAttribute('role', 'status');
    this.list = button('garage-door-list', 'Tout le monde', () => actions.list());
    const close = button('garage-door-close', '✕', () => actions.close());
    close.setAttribute('aria-label', 'Fermer');
    this.bar.append(this.title, this.list, close);
    this.names.className = 'garage-visitors';
    host.append(this.names, this.bar);
    this.render({ open: false, connected: false, shown: [], more: 0 });
  }

  render(s: DoorState): void {
    this.state = s;
    this.bar.hidden = this.names.hidden = !s.open;
    const n = s.shown.length + s.more;
    this.title.textContent = s.notice ?? (!s.connected ? 'Relie ton compte à l’ordinateur pour voir tes amis' : n === 0 ? 'Aucun ami en ligne' : n === 1 ? '1 ami en ligne' : `${n} amis en ligne`);
    this.list.hidden = !s.connected;
    this.list.textContent = s.more ? `Tout le monde (+${s.more})` : 'Tout le monde';
    this.names.replaceChildren(
      ...s.shown.map((v) => {
        const b = button('garage-visitor', v.name, () => this.actions.pick(v.slot));
        b.dataset.riding = String(v.riding);
        const doing = v.activity && ACTIVITY_LABEL[v.activity];
        const line = [doing, v.riding ? 'Rejoindre' : undefined].filter(Boolean).join(' · ');
        if (line) {
          const small = document.createElement('small');
          small.textContent = line;
          b.append(small);
        }
        b.setAttribute('aria-label', v.riding ? `${v.name}, ${doing?.toLowerCase() ?? 'en sortie'} : rejoindre` : `${v.name}, ${doing?.toLowerCase() ?? 'en ligne'}`);
        b.style.display = 'none';
        return b;
      }),
    );
  }

  /** Pose chaque nom au-dessus de la place de son ami. */
  place(rects: readonly (SpotRect | null)[]): void {
    if (!this.state?.open) return;
    [...this.names.children].forEach((el, k) => {
      const b = el as HTMLElement;
      const r = rects[k];
      b.style.display = r ? '' : 'none';
      // En quinconce : la place du milieu, plus loin, garde son nom plus haut.
      if (r) Object.assign(b.style, { left: `${Math.round(r.x + r.w / 2)}px`, top: `${Math.max(NAME_MIN_PX, Math.round(r.y - (k % 2 ? 22 : 0)))}px` });
    });
  }
}
