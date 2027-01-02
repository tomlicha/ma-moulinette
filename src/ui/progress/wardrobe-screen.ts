import './wardrobe-screen.css';
import { tr } from '../../shared/i18n/tr';
import type { Paints, WardrobeSport } from '../../domain/progress/wardrobe/pieces';
import type { Figure } from '../../shared/figure';
import { ClosetTurn } from './closet-turn';
import { DialogLife } from './dialog-life';
import { MirrorStage, type MirrorRider } from './mirror-stage';

export interface WardrobeScreenDeps {
  rider: (canvas: HTMLCanvasElement, kit: Paints, sport: WardrobeSport, figure: Figure) => Promise<Omit<MirrorRider, 'reveal'>>;
  /** L'écran vient de se fermer (croix, Échap, sortie qui démarre). */
  closed: () => void;
  /** On quitte la page : ce qui était gardé pour une réouverture se libère. */
  left: () => void;
}

// Gabarit statique. Le panneau reprend les classes de celui du garage (index.html, home.css) : un seul et même menu.
const TEMPLATE = `
<div class="ws-stage" data-w="stage">
  <p data-w="noStage" hidden>${tr('Ton coureur ne peut pas être dessiné sur cet appareil.')}</p>
  <button type="button" class="ws-turn" data-w="turnLeft" aria-label="${tr('Tourner le coureur vers la gauche')}">‹</button>
  <button type="button" class="ws-turn" data-w="turnRight" aria-label="${tr('Tourner le coureur vers la droite')}">›</button>
</div>
<aside class="garage-panel garage-wardrobe" data-side="right" tabindex="-1" autofocus>
  <header class="garage-panel-head">
    <div><span class="home-kicker" data-w="kicker"></span><h2 id="ws-title" data-w="title"></h2></div>
    <span data-w="drops" hidden></span>
    <button class="garage-panel-close" type="button" data-w="close" aria-label="${tr('Fermer')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
  </header>
  <div class="gw-body" data-w="body"></div>
</aside>`;

/**
 * « Ta tenue » sans le garage (ancien menu, scène 3D indisponible) : le même panneau qu'au garage à droite, le coureur à
 * gauche, qu'on tourne aux flèches ou en glissant. Une Vue : le contenu du panneau vient de `GarageWardrobeView`.
 */
export function setupWardrobeScreen(deps: WardrobeScreenDeps) {
  const dialog = document.createElement('dialog');
  dialog.className = 'wardrobe-screen';
  dialog.setAttribute('aria-labelledby', 'ws-title');
  dialog.innerHTML = TEMPLATE;
  document.body.append(dialog);
  const el = <T extends HTMLElement = HTMLElement>(k: string) => dialog.querySelector<T>(`[data-w="${k}"]`)!;
  const stage = el('stage');
  const arrows = [el('turnLeft'), el('turnRight')];

  const mirror = new MirrorStage({
    open(kit, sport, figure) {
      const canvas = document.createElement('canvas');
      stage.prepend(canvas);
      return deps.rider(canvas, kit, sport, figure).then(
        (rider) => ({
          reveal: (on) => void (canvas.hidden = !on),
          paint: (next) => rider.paint(next),
          turn: (degrees) => rider.turn(degrees),
          setFigure: (f) => rider.setFigure(f),
          dispose() {
            rider.dispose();
            canvas.remove();
          },
        }),
        (e: unknown) => {
          canvas.remove();
          throw e;
        },
      );
    },
    drawn(ok) {
      el('noStage').hidden = ok;
      for (const arrow of arrows) arrow.hidden = !ok;
    },
  });
  const turn = new ClosetTurn((degrees) => {
    stage.dataset.turn = String(degrees);
    mirror.turn(degrees);
  });

  el('turnLeft').addEventListener('click', () => turn.step(-1));
  el('turnRight').addEventListener('click', () => turn.step(1));
  stage.addEventListener('pointerdown', (e) => {
    // Une flèche garde son appui : le capturer ici avalerait son clic.
    if (e.button !== 0 || (e.target as Element).closest('button')) return;
    stage.setPointerCapture(e.pointerId);
    turn.press(e.pointerId, e.clientX);
  });
  stage.addEventListener('pointermove', (e) => turn.move(e.pointerId, e.clientX));
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) stage.addEventListener(type, (e) => turn.release(e.pointerId));
  dialog.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    turn.step(e.key === 'ArrowLeft' ? -1 : 1);
  });
  const panel = dialog.querySelector('.garage-panel')!;
  const life = new DialogLife({
    dialog,
    mark: (open) => void panel.toggleAttribute('data-open', open),
    tidy() {
      mirror.close();
      turn.reset();
      delete stage.dataset.turn;
      deps.closed();
    },
  });
  el('close').addEventListener('click', () => life.shut());
  dialog.addEventListener('close', () => life.settle());
  // La sortie peut démarrer d'elle-même (au pédalage) : l'écran ne reste pas par-dessus.
  addEventListener('hashchange', () => {
    life.shut();
    mirror.release();
    deps.left();
  });

  return {
    /** Où `GarageWardrobeView` écrit le panneau. */
    body: el('body'),
    heading: { kicker: el('kicker'), title: el('title'), balance: el('drops') },
    show(kit: Paints, sport: WardrobeSport, figure: Figure): void {
      life.show();
      mirror.show(kit, sport, figure);
    },
    hide(): void {
      life.shut();
    },
  };
}
