import { tr } from '../../shared/i18n/tr';
import './level-party.css';
import type { Piece } from '../../domain/progress/wardrobe/pieces';
import { swatchOf } from './closet-model';
import { Fireworks } from './fireworks-model';
import { FILL_MS } from './level-bar';
import { PartyQueue } from './party-queue';
import { pieceArt } from './piece-art';

/**
 * La fête d'un niveau passé en route (docs/design/hud.md) : feu d'artifice et confettis sur la vue, et une carte avec le
 * niveau et les trois pièces à choisir à l'arrivée. Rien à toucher. La Vue affiche : les niveaux à fêter lui sont donnés.
 */
export const PARTY_MS = 6000;

export function partyText(level: number, offer: readonly Piece[]): { title: string; note: string } {
  return { title: tr('Niveau {level} !', { level }), note: offer.length ? tr('À choisir à l’arrivée') : '' };
}

export interface LevelPartyDeps {
  wardrobeOffer: (level: number) => readonly Piece[];
  /** La fête ne se verrait pas, ou un carrefour, un défi, occupe l'écran : elle attend. */
  busy: () => boolean;
  /** Appareil en qualité réduite : moins de particules, et un canevas sans surdensité. */
  light: boolean;
  reducedMotion: () => boolean;
}

// Gabarit statique : le niveau et les pièces sont posés ensuite.
const TEMPLATE = `<h2 data-hp="title"></h2><div class="hp-offer" data-hp="offer"></div><p data-hp="note"></p>`;

export function setupLevelParty(hud: HTMLElement, deps: LevelPartyDeps) {
  const card = document.createElement('section');
  card.className = 'hud-p hud-party';
  card.setAttribute('role', 'status');
  card.hidden = true;
  card.innerHTML = TEMPLATE;
  // Dans la scène, après le carrefour : level-party.css s'efface devant lui.
  (hud.querySelector('.hud-stage') ?? hud).append(card);
  const el = (k: string) => card.querySelector<HTMLElement>(`[data-hp="${k}"]`)!;
  let canvas: HTMLCanvasElement | undefined;
  let frame = 0;

  function piece(p: Piece): HTMLElement {
    const box = document.createElement('div');
    box.className = 'hp-piece';
    const art = document.createElement('i');
    art.innerHTML = pieceArt(p); // dessin issu de notre catalogue
    art.style.setProperty('--piece', swatchOf(p));
    const name = document.createElement('b');
    name.textContent = p.name;
    box.append(art, name);
    return box;
  }

  function stopFireworks() {
    cancelAnimationFrame(frame);
    canvas?.remove();
    canvas = undefined;
  }

  function fireworks() {
    stopFireworks();
    const width = hud.clientWidth;
    const height = hud.clientHeight;
    const density = deps.light ? 1 : Math.min(2, window.devicePixelRatio || 1);
    canvas = document.createElement('canvas');
    canvas.className = 'hp-canvas';
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    hud.append(canvas);
    const show = new Fireworks({ width, height, bursts: deps.light ? 4 : 6, confetti: deps.light ? 60 : 140 });
    let last: number | undefined;
    const draw = (now: number) => {
      const sparks = show.step(last === undefined ? 0.016 : Math.min(0.1, (now - last) / 1000));
      last = now;
      ctx.setTransform(density, 0, 0, density, 0, 0);
      ctx.clearRect(0, 0, width, height);
      for (const s of sparks) {
        ctx.globalAlpha = Math.max(0, Math.min(1, (s.life - s.age) / 0.5));
        ctx.fillStyle = s.color;
        if (s.kind === 'spark') {
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.save();
          ctx.translate(s.x, s.y);
          ctx.rotate(s.angle);
          ctx.fillRect(-s.size / 2, -s.size / 4, s.size, s.size / 2);
          ctx.restore();
        }
      }
      if (show.done) stopFireworks();
      else frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
  }

  const queue = new PartyQueue<number>({
    delayMs: FILL_MS,
    ms: PARTY_MS,
    busy: deps.busy,
    show(level) {
      const offer = deps.wardrobeOffer(level);
      const text = partyText(level, offer);
      el('title').textContent = text.title;
      el('note').textContent = text.note;
      el('note').hidden = !text.note;
      el('offer').replaceChildren(...offer.map(piece));
      el('offer').hidden = !offer.length;
      card.hidden = false;
      if (!deps.reducedMotion()) fireworks();
    },
    hide() {
      card.hidden = true;
      stopFireworks();
    },
  });

  return {
    show: (levels: readonly number[]) => queue.push(levels),
    clear: () => queue.clear(),
  };
}
