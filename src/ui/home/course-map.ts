import { tr } from '../../shared/i18n/tr';
import type { CourseDef, RoadNetwork } from '../../domain/course/network';
import { renderCourseProfile, renderNetworkMap } from '../../domain/course/network-map';
import { courseSummary } from './course-selection';

export interface CourseMap {
  /** Met la carte à jour pour le parcours retenu. */
  show(course: CourseDef): void;
  /** Ouvre la grande carte sur ce parcours, sans changer le parcours retenu. */
  open(course: CourseDef): void;
}

interface Elements {
  /** Touche de la carte miniature, dans la carte « Monde » : elle ouvre la grande carte. */
  thumb: HTMLButtonElement;
  dialog: HTMLDialogElement;
  title: HTMLElement;
  description: HTMLElement;
  plan: HTMLElement;
  profile: HTMLElement;
  close: HTMLButtonElement;
}

/** Hauteur du dessin de la carte en unités du SVG. */
const PLAN_UNITS = 1500;
/** Largeur que garde, au moins, la colonne de droite (titre, description, profil), en px. */
const SIDE_MIN = 280;

export interface PlanBox {
  /** Hauteur disponible pour le plan (toute la hauteur de la boîte, moins ses marges). */
  height: number;
  /** Largeur disponible pour le plan : la boîte moins la colonne de droite et l'écart. */
  width: number;
}

/**
 * Taille du plan, en pixels de hauteur : toute la hauteur disponible, sans dépasser la largeur laissée par la colonne de
 * droite (un monde étendu en largeur, comme celui de l'Alpe, est alors moins haut). Rien ne défile.
 */
export function planHeight(box: PlanBox, aspect: { width: number; height: number }): number {
  return Math.max(120, Math.round(Math.min(box.height, (box.width * aspect.height) / aspect.width)));
}

/**
 * Taille des noms de lieux à l'écran, en px, et plus petit texte permis : 13 et 12,5 px sur une carte haute ; sur un
 * téléphone couché, où la carte n'a que la hauteur de l'écran, les textes se resserrent jusqu'à 10 px pour ne pas se
 * chevaucher.
 */
export function planText(height: number): { namePx: number; minPx: number } {
  const namePx = Math.max(10, Math.min(13, height / 57));
  return { namePx: Math.round(namePx * 10) / 10, minPx: Math.min(12.5, Math.round(namePx * 10) / 10) };
}

/**
 * Cartes du parcours sur l'écran de choix : une miniature dans la carte « Monde » (le parcours retenu en couleur, l'autre en
 * retrait), qui s'agrandit en une carte avec les noms des carrefours, les kilomètres et le profil d'altitude.
 */
export function setupCourseMap(network: RoadNetwork, el: Elements): CourseMap {
  let current: CourseDef | undefined;

  const openFull = (current: CourseDef) => {
    const world = network.worldOf(current.id);
    el.title.textContent = world.name;
    // Une vraie route crédite ses sources (tracé, relief), comme leurs licences le demandent.
    const credit = current.credit ? ` ${current.credit}` : '';
    el.description.textContent = `${current.name} · ${courseSummary(network.courseStats(current))}. ${current.description}${credit}`;
    if (!el.dialog.open) el.dialog.showModal();
    // La boîte a la hauteur de l'écran : le plan en prend toute la hauteur, dans la largeur que laisse la colonne de droite.
    const card = el.plan.parentElement!;
    const cs = getComputedStyle(card);
    const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    const gap = parseFloat(cs.columnGap) || 0;
    const cardMaxW = Math.min(window.innerWidth, parseFloat(cs.maxWidth) || Infinity);
    const aspect = renderNetworkMap(network, { layout: 'plan', selected: current.id, labels: 'none', stepM: 200 });
    const height = planHeight({ height: el.plan.clientHeight, width: cardMaxW - padX - gap - SIDE_MIN }, aspect);
    // Les textes se grossissent pour garder leur taille à l'écran une fois la carte ramenée à `height` pixels.
    const text = planText(height);
    // Carte basse (téléphone couché) : pas de légende, qui couvrirait les lieux du nord ; la description nomme le parcours.
    const fontScale = Math.max(1, Math.min(3, (PLAN_UNITS * text.namePx) / (16 * height)));
    el.plan.innerHTML = renderNetworkMap(network, {
      layout: 'plan', selected: current.id, labels: 'nodes', fontScale, pxPerUnit: height / PLAN_UNITS, minTextPx: text.minPx, legend: height >= 500,
    }).svg;
    el.plan.querySelector('svg')!.style.height = `${height}px`;
    // Le profil est dessiné à la largeur de sa colonne (ses textes gardent leur taille), aplati : la carte reste la vedette.
    const width = Math.max(240, Math.round(el.profile.clientWidth || 440));
    const short = window.innerHeight < 600;
    el.profile.innerHTML = renderCourseProfile(network, current.id, width, short ? 1 : 1.1, short ? 48 : 80).svg;
  };

  el.thumb.addEventListener('click', () => current && openFull(current));
  el.close.addEventListener('click', () => el.dialog.close());
  // Un clic sur le fond (hors de la carte) ferme, comme Échap.
  el.dialog.addEventListener('click', (e) => {
    if (e.target === el.dialog) el.dialog.close();
  });

  return {
    show(course) {
      current = course;
      el.thumb.innerHTML = renderNetworkMap(network, { layout: 'plan', selected: course.id, labels: 'none', stepM: 60 }).svg;
      el.thumb.setAttribute('aria-label', tr('Agrandir la carte : {name}', { name: course.name }));
      // Si la grande carte est ouverte, elle suit.
      if (el.dialog.open) openFull(course);
    },
    open: openFull,
  };
}
