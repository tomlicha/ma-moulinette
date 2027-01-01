import { tr } from '../../../shared/i18n/tr';
import type { WorldMapIntents, WorldMapScreen } from '../../../app/world-map-session';
import type { RoadNetwork } from '../../../domain/course/network';
import { courseOutline, renderCourseSparkline, type CourseOutline } from '../../../domain/course/network-map';
import { MAP_SPOTS, mapFrame, projectRoute, type MapFrame } from '../../../domain/course/world-map';
import { courseKicker, coursesFor } from '../course-selection';
import { courseArt } from '../home-course-art';
import { courseCard } from './card-model';
import { drawDecor, type Routes } from './draw-decor';
import { drawRoutes } from './draw-routes';
import './world-map.css';

interface Deps {
  network: RoadNetwork;
  /** Saison d'hiver : Montréal et Mont-Tremblant sous la neige. */
  winter: boolean;
  /** À vélo ou à pied : qui parcourt le tracé. */
  sport(): 'bike' | 'run';
  /** « Moins d'animations » : relu à chaque dessin. */
  reducedMotion(): boolean;
}

const SHELL = `
  <div class="wm-area">
    <div class="wm-stage">
      <div class="wm-decor"></div>
      <div class="wm-routes"></div>
      <div class="wm-pins" role="group" aria-label="${tr('Parcours')}"></div>
      <aside class="wm-card" aria-live="polite"></aside>
      <div class="wm-title"><small class="wm-kicker"></small><h2 id="wm-title">${tr('Choisis ton parcours')}</h2></div>
    </div>
  </div>
  <p class="wm-turn">${tr('Tourne ton appareil à l’horizontale pour voir la carte.')}</p>
  <button class="wm-close" type="button" aria-label="${tr('Fermer')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;

/**
 * La carte des parcours plein cadre : le monde illustré, les parcours posés dessus et la fiche de celui qu'on regarde.
 * Affiche et signale des intentions ; `WorldMapSession` décide.
 */
export class WorldMapView implements WorldMapScreen {
  private intents: WorldMapIntents | undefined;
  private highlighted = '';
  private opener: HTMLElement | null = null;
  private frame: MapFrame | undefined;
  private routes: Routes = {};
  private outlines: Record<string, CourseOutline> | undefined;
  private redraw: number | undefined;

  constructor(
    private readonly dialog: HTMLDialogElement,
    private readonly deps: Deps,
  ) {
    dialog.innerHTML = SHELL;
    dialog.addEventListener('click', (e) => this.click(e));
    // Échap ferme la fenêtre de lui-même : la suite est la même que pour la croix.
    dialog.addEventListener('close', () => this.intents?.dismiss());
    window.addEventListener('resize', () => this.resized());
  }

  bind(intents: WorldMapIntents): void {
    this.intents = intents;
  }

  open(highlighted: string, opener: HTMLElement | null): void {
    this.highlighted = highlighted;
    this.opener = opener;
    if (!this.dialog.open) this.dialog.showModal();
    this.layout();
    this.el(`.wm-pin[data-id="${highlighted}"]`).focus({ preventScroll: true });
  }

  highlight(id: string): void {
    this.highlighted = id;
    this.showHighlight();
  }

  close(): void {
    if (this.dialog.open) this.dialog.close();
    // Rien ne reste à animer ni en mémoire.
    for (const layer of ['.wm-decor', '.wm-routes', '.wm-pins', '.wm-card']) this.el(layer).innerHTML = '';
    this.frame = undefined;
    // WebKit ne garde pas le focus d'un bouton touché : on le rend nous-mêmes.
    this.opener?.focus({ preventScroll: true });
    this.opener = null;
  }

  private el<T extends HTMLElement = HTMLElement>(selector: string): T {
    return this.dialog.querySelector<T>(selector)!;
  }

  private click(e: Event): void {
    const target = e.target as Element;
    if (target.closest('.wm-close')) return this.intents?.dismiss();
    if (target.closest('.wm-go')) return this.intents?.choose();
    if (target.closest('.wm-plan')) return this.intents?.detail();
    const id = target.closest('[data-id]')?.getAttribute('data-id');
    if (id) this.intents?.highlight(id);
  }

  private resized(): void {
    if (!this.frame || this.redraw !== undefined) return;
    this.redraw = requestAnimationFrame(() => {
      this.redraw = undefined;
      if (!this.frame) return;
      const focused = (document.activeElement as HTMLElement | null)?.dataset.id;
      this.layout();
      if (focused) this.el(`.wm-pin[data-id="${focused}"]`).focus({ preventScroll: true });
    });
  }

  /** Tout le dessin, à la taille de la fenêtre. */
  private layout(): void {
    const area = this.el('.wm-area');
    // Les bandes de l'encoche, en marge intérieure de la zone (world-map.css).
    const { paddingLeft, paddingRight } = getComputedStyle(area);
    const inset = { left: parseFloat(paddingLeft) || 0, right: parseFloat(paddingRight) || 0 };
    const frame = mapFrame(area.clientWidth || window.innerWidth, area.clientHeight || window.innerHeight, inset);
    this.frame = frame;
    const stage = this.el('.wm-stage');
    Object.assign(stage.style, { width: `${frame.width}px`, height: `${frame.height}px`, left: `${frame.left}px`, top: `${frame.top}px`, transform: `scale(${frame.scale})` });
    stage.toggleAttribute('data-phone', frame.phone);

    this.outlines ??= Object.fromEntries(this.deps.network.courses.map((c) => [c.id, courseOutline(this.deps.network, c.id, MAP_SPOTS[c.id]!.stepM)]));
    const courses = coursesFor(this.deps.network, this.deps.sport());
    this.routes = Object.fromEntries(courses.map((c) => [c.id, projectRoute(this.outlines![c.id]!.points, MAP_SPOTS[c.id]!, frame)]));

    const decor = this.el('.wm-decor');
    Object.assign(decor.style, { left: `${-frame.bleed.x}px`, top: `${-frame.bleed.y}px` });
    decor.innerHTML = drawDecor(frame, this.routes, { winter: this.deps.winter });
    this.el('.wm-pins').replaceChildren(...courses.map((c) => this.pin(c.id, frame)));
    this.showHighlight();
  }

  private pin(id: string, frame: MapFrame): HTMLButtonElement {
    const course = this.deps.network.course(id)!;
    const spot = MAP_SPOTS[id]!;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'wm-pin';
    b.dataset.id = id;
    b.style.left = `${spot.pin[0] * frame.width}px`;
    b.style.top = `${spot.pin[1] * frame.height}px`;
    // Des dessins et des noms issus de nos propres données.
    b.innerHTML = `<span class="wm-med"><svg viewBox="180 0 440 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${courseArt(id, 'wm-pin-')}</svg></span><span class="wm-tag"><b></b><i></i></span>`;
    b.querySelector('b')!.textContent = course.name;
    b.querySelector('i')!.textContent = courseCard(course, this.outlines![id]!).pinLine;
    return b;
  }

  /** Ce qui suit le parcours regardé : les tracés, les pastilles, la fiche et le cartouche. */
  private showHighlight(): void {
    const frame = this.frame;
    if (!frame) return;
    const id = this.highlighted;
    const { network, winter } = this.deps;
    const course = network.course(id)!;

    this.el('.wm-routes').innerHTML = drawRoutes(frame, this.routes, id, this.deps.sport(), this.deps.reducedMotion());
    for (const b of this.dialog.querySelectorAll<HTMLElement>('.wm-pin')) b.setAttribute('aria-pressed', String(b.dataset.id === id));
    this.el('.wm-kicker').textContent = courseKicker(course, network.worldOf(id).def, winter);

    const card = courseCard(course, this.outlines![id]!);
    const banner = frame.phone
      ? ''
      : `<div class="wm-banner"><svg viewBox="0 0 800 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${courseArt(id, 'wm-card-')}</svg></div>`;
    const chips = card.chips.map((c) => `<span><b>${c.value}</b>${c.label}</span>`).join('');
    this.el('.wm-card').innerHTML =
      `${banner}<div class="wm-card-body"><h3></h3><div class="wm-chips">${chips}</div>` +
      // Plus bas sur téléphone : la fiche ne doit pas monter sur les parcours.
      (card.profile ? `<div class="wm-spark">${renderCourseSparkline(network, id, 284, frame.phone ? 40 : 54).svg}</div>` : '') +
      `<div class="wm-actions"><button class="wm-go" type="button">${tr('Choisir ce parcours')}</button><button class="wm-plan" type="button" aria-haspopup="dialog">${tr('Plan détaillé')}</button></div>` +
      '<small class="wm-credit"></small></div>';
    this.el('.wm-card h3').textContent = card.name;
    this.el('.wm-credit').textContent = card.credit ?? '';
  }
}
