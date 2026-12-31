import { tr } from '../../shared/i18n/tr';
import type { GarageObject } from '../../domain/garage/layout';

/** Ce qu'on peut toucher dans le garage : ses objets et le personnage. */
export type GarageSpot = GarageObject | 'rider';

/** Un rectangle à l'écran, en pixels CSS depuis le coin de la scène. */
export interface SpotRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface SpotSpec {
  label: string;
  /** Étiquette courte, montrée au survol et au clavier : le mot du menu et de la barre. */
  tag: string;
}

/** Du fond vers l'avant : un objet posé devant un autre (l'enveloppe sur le bureau, le personnage) passe dessus. */
export const SPOTS: Record<GarageSpot, SpotSpec> = {
  wardrobe: { label: tr('La penderie : ta tenue'), tag: tr('Tenue') },
  board: { label: tr('Le tableau : ta séance'), tag: tr('Séance') },
  showcase: { label: tr('La vitrine : tes défis'), tag: tr('Défis') },
  records: { label: tr('La vitrine : le Hall of fame'), tag: tr('Records') },
  poster: { label: tr('L’affiche : les parcours'), tag: tr('Parcours') },
  posterPrev: { label: tr('Parcours précédent'), tag: tr('Précédent') },
  posterNext: { label: tr('Parcours suivant'), tag: tr('Suivant') },
  rides: { label: tr('Les affiches : les sorties'), tag: tr('Sorties') },
  computer: { label: tr('L’ordinateur : tes comptes reliés'), tag: tr('Comptes reliés') },
  door: { label: tr('La porte du garage : rouler avec d’autres'), tag: tr('Amis') },
  envelope: { label: tr('Nouveautés'), tag: tr('Nouveautés') },
  shoes: { label: tr('Les chaussures de course'), tag: tr('Tapis') },
  bike: { label: tr('Le vélo'), tag: tr('Home trainer') },
  rider: { label: tr('Ta fiche de coureur'), tag: tr('Moi') },
};

/** Taille minimale d'une cible tactile, en px. */
const MIN = 44;
/** Place au-dessus d'un objet pour son étiquette, sous l'en-tête, en px. */
const TAG_ROOM = 72;

/** La cible d'un objet : son rectangle, agrandi autour de son centre jusqu'à la taille minimale d'un toucher. */
export function spotBox(r: SpotRect): SpotRect {
  const w = Math.max(MIN, r.w);
  const h = Math.max(MIN, r.h);
  return { x: r.x - (w - r.w) / 2, y: r.y - (h - r.h) / 2, w, h };
}

/**
 * Les objets du garage, en boutons posés sur la scène 3D (docs/design/accueil-garage.md) : chacun suit la place de son
 * objet à l'écran et signale qu'on l'a touché. Une Vue : elle ne sait pas ce que fait chaque objet.
 */
export class GarageSpotsView {
  private readonly buttons = new Map<GarageSpot, HTMLButtonElement>();
  private readonly placed = new Map<GarageSpot, string>();

  constructor(private readonly host: HTMLElement, onPick: (spot: GarageSpot) => void) {
    for (const [id, spec] of Object.entries(SPOTS) as [GarageSpot, SpotSpec][]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'garage-spot';
      b.dataset.spot = id;
      b.setAttribute('aria-label', spec.label);
      const tag = document.createElement('span');
      tag.className = 'garage-spot-tag';
      tag.setAttribute('aria-hidden', 'true');
      tag.textContent = spec.tag;
      b.append(tag);
      b.style.display = 'none'; // tant que la scène n'a pas dit où il est
      b.addEventListener('click', () => onPick(id));
      host.append(b);
      this.buttons.set(id, b);
    }
  }

  /** Pose chaque bouton sur son objet ; un objet hors de l'écran n'a pas de bouton. */
  place(rects: Partial<Record<GarageSpot, SpotRect | null>>): void {
    for (const [id, b] of this.buttons) {
      const r = rects[id];
      if (!r) {
        b.style.display = 'none';
        continue;
      }
      const { x, y, w, h } = spotBox(r);
      const key = `${Math.round(x)},${Math.round(y)},${Math.round(w)},${Math.round(h)}`;
      b.style.display = '';
      // Un objet tout en haut de l'écran (le placard d'un téléphone) porte son étiquette à l'intérieur, sous la marque.
      if (y < TAG_ROOM) b.dataset.tagAt = 'inside';
      else delete b.dataset.tagAt;
      if (this.placed.get(id) === key) continue;
      this.placed.set(id, key);
      Object.assign(b.style, { left: `${Math.round(x)}px`, top: `${Math.round(y)}px`, width: `${Math.round(w)}px`, height: `${Math.round(h)}px` });
    }
  }

  /** La place de l'étiquette d'un objet à l'écran, depuis le coin de la scène ; rien si elle ne se voit pas. */
  tagRect(spot: GarageSpot): SpotRect | undefined {
    const t = this.buttons.get(spot)!.querySelector('.garage-spot-tag')!.getBoundingClientRect();
    if (!t.width) return undefined;
    const o = this.host.getBoundingClientRect();
    return { x: t.left - o.left, y: t.top - o.top, w: t.width, h: t.height };
  }

  /** L'étiquette posée plus bas (« Moi », sous la tête, quand les noms des amis ont besoin de la place). */
  setTagLow(spot: GarageSpot, on: boolean): void {
    this.buttons.get(spot)!.toggleAttribute('data-tag-low', on);
  }

  /** Autre chose s'affiche sur l'objet (l'enseigne, les noms) : son étiquette s'efface. */
  setBusy(spot: GarageSpot, on: boolean): void {
    this.buttons.get(spot)!.toggleAttribute('data-busy', on);
  }

  /** Montre ou cache un objet (la porte, seulement quand on peut rouler avec d'autres). */
  setShown(spot: GarageSpot, shown: boolean): void {
    this.buttons.get(spot)!.hidden = !shown;
  }

  /** Nouveau libellé (le vélo qui n'est pas encore installé, par exemple). */
  setLabel(spot: GarageSpot, label: string, tag?: string): void {
    const b = this.buttons.get(spot)!;
    b.setAttribute('aria-label', label);
    if (tag) b.querySelector('.garage-spot-tag')!.textContent = tag;
  }

  /** Une pastille sur l'objet (des nouveautés non lues). */
  setDot(spot: GarageSpot, on: boolean): void {
    this.buttons.get(spot)!.toggleAttribute('data-dot', on);
  }

  /** Le bouton d'un objet, pour y rendre le focus. */
  button(spot: GarageSpot): HTMLButtonElement {
    return this.buttons.get(spot)!;
  }
}
