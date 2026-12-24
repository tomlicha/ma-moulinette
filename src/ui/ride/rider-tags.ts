import type { RiderTag } from '../../render/riders/others';

/** Au-delà, le nom est discret : les coureurs lointains ne doivent pas masquer la route. */
const FAR_M = 80;
/** Le bas du nom du meneur reste au moins à cela sous le panneau de puissance, en px : sa couronne le remonte haut. */
const UNDER_PANEL_PX = 30;
/** Le panneau ne bouge guère : on ne le remesure qu'à cet intervalle, en ms. */
const MEASURE_EVERY_MS = 500;

/** La hauteur à donner au bas d'un nom pour qu'il ne passe pas sous `panel` (pixels CSS, repère du canevas). */
export function belowPanel(x: number, y: number, panel: { left: number; right: number; bottom: number } | undefined): number {
  return panel && x > panel.left && x < panel.right ? Math.max(y, panel.bottom + UNDER_PANEL_PX) : y;
}

/**
 * Noms des autres coureurs, posés au-dessus d'eux sur la vue 3D. Un élément par coureur, gardé d'une image à l'autre et
 * déplacé par `transform` : pas de reconstruction du DOM à chaque image. Le nom vient d'un autre joueur : il entre par
 * `textContent`, jamais comme HTML.
 */
export class RiderTags {
  private readonly items = new Map<number, { el: HTMLElement; name: HTMLElement; dist: HTMLElement; doing: HTMLElement }>();
  private panel: { left: number; right: number; bottom: number } | undefined;
  private measuredAt = -Infinity;

  constructor(private readonly host: HTMLElement) {}

  set(tags: readonly RiderTag[]): void {
    const seen = new Set<number>();
    for (const t of tags) {
      seen.add(t.slot);
      let it = this.items.get(t.slot);
      if (!it) {
        const el = document.createElement('div');
        el.className = 'rider-tag';
        const name = document.createElement('span');
        name.className = 'rider-tag-name';
        const dist = document.createElement('span');
        dist.className = 'rider-tag-dist';
        const doing = document.createElement('span');
        doing.className = 'rider-tag-doing';
        el.append(name, dist, doing);
        this.host.append(el);
        this.items.set(t.slot, (it = { el, name, dist, doing }));
      }
      if (it.name.textContent !== t.name) it.name.textContent = t.name;
      const m = `${Math.round(t.distanceM / 5) * 5} m`;
      if (it.dist.textContent !== m) it.dist.textContent = m;
      if (it.doing.textContent !== (t.doing ?? '')) it.doing.textContent = t.doing ?? '';
      it.el.classList.toggle('doing', !!t.doing);
      if (t.doing) void import('./rider-tags.css');
      it.el.classList.toggle('far', !t.leader && t.distanceM > FAR_M);
      it.el.classList.toggle('leader', !!t.leader);
      const y = t.leader ? belowPanel(t.x, t.y, this.powerPanel()) : t.y;
      it.el.style.transform = `translate(${t.x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
    for (const [slot, it] of this.items) {
      if (seen.has(slot)) continue;
      it.el.remove();
      this.items.delete(slot);
    }
  }

  clear(): void {
    this.set([]);
  }

  /** Le panneau de puissance, en haut au milieu, dans le repère des noms. */
  private powerPanel() {
    const now = performance.now();
    if (now - this.measuredAt >= MEASURE_EVERY_MS) {
      this.measuredAt = now;
      const host = this.host.getBoundingClientRect();
      const r = this.host.ownerDocument.querySelector('#hud .hud-center')?.getBoundingClientRect();
      this.panel = r && r.height > 0 ? { left: r.left - host.left, right: r.right - host.left, bottom: r.bottom - host.top } : undefined;
    }
    return this.panel;
  }
}

/** Pastille « En ligne · N autres coureurs » de l'écran Sortie ; cachée hors connexion. */
export function crowdLine(population: number): string {
  const others = Math.max(0, population - 1);
  if (others === 0) return 'En ligne · seul pour l’instant';
  return `En ligne · ${others} autre${others > 1 ? 's' : ''} coureur${others > 1 ? 's' : ''}`;
}
