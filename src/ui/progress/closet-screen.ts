import './closet.css';
import { tr } from '../../shared/i18n/tr';
import { pieceById, RECORD_CHOICE, RECORD_PIECE, slotsOf, type Slot, type WardrobeSport } from '../../domain/progress/wardrobe/pieces';
import { ClosetTurn } from './closet-turn';
import { backLabel, buyButton, challengeCard, choicesLabel, doneCount, figureChoices, groupFace, groupLabel, ORIGIN_SWATCH, menuSlotOf, menuSlots, originLabel, shownSlot, slotLabel, subSlots, swatchOf, type ChallengeCard } from './closet-model';
import type { Figure } from '../../shared/figure';
import { outfitWith, withRecordJersey } from '../../domain/progress/wardrobe/wardrobe';
import { pressBuy } from '../../domain/progress/credits/wallet';
import { paintDropsBalance } from './drops-balance';
import { dropsLabel } from './progress-text';
import { CLOSET_PER_PAGE, slotCells, type ClosetContent } from '../../domain/progress/wardrobe/closet-content';

/**
 * Le vestiaire et les défis (docs/design/defis.md), ouverts depuis la progression : « Ta tenue » (l'atelier : les
 * emplacements, le coureur, les pièces), le choix de la pièce d'un niveau, et le mur des défis. Une boîte de dialogue
 * plein écran, sans défilement. La Vue affiche et signale les gestes ; les règles sont dans domain/progress.
 */

export type ClosetTab = 'outfit' | 'challenges';

export type { ClosetContent };

export interface ClosetStage {
  paint(outfit: ClosetContent['outfit']): void;
  turn(degrees: number): void;
  setFigure(figure: Figure): Promise<void>;
  dispose(): void;
}

export interface ClosetDeps {
  content: () => ClosetContent;
  wear: (slot: Slot, pieceId: string | undefined) => void;
  /** Acheter une pièce de la boutique et la porter. */
  buy: (pieceId: string) => void;
  choose: (level: number, pieceId: string) => void;
  /** Porter l'autre personnage. */
  chooseFigure: (figure: Figure) => void;
  /** « Ta tenue » au garage : vrai si le garage a ouvert son vestiaire (l'écran se ferme alors). */
  openOutfit?: () => boolean;
  /** Le coureur en 3D sur ce canevas ; rejette si l'appareil ne peut pas le dessiner. */
  stage: (canvas: HTMLCanvasElement, outfit: ClosetContent['outfit'], sport: WardrobeSport, figure: Figure) => Promise<ClosetStage>;
}

// Gabarit statique : les noms et les nombres sont posés ensuite par textContent.
const TEMPLATE = `
<div class="cl" tabindex="-1" autofocus>
  <header class="cl-head">
    <button type="button" class="cl-pill" data-c="back"></button>
    <h2 id="cl-title" data-c="title"></h2>
    <div class="cl-figure" role="group" aria-label="${tr('Personnage')}" data-c="figure"></div>
    <div class="cl-tabs">
      <button type="button" class="cl-pill" data-c="tabOutfit">${tr('Ta tenue')}</button>
      <button type="button" class="cl-pill" data-c="tabChallenges"></button>
    </div>
  </header>
  <div class="cl-outfit" data-c="outfit">
    <nav class="cl-slots" aria-label="${tr('Emplacements')}" data-c="slots"></nav>
    <section class="cl-card cl-mirror" aria-label="${tr('Ton coureur')}">
      <div class="cl-wallet"><b class="cl-level" data-c="level"></b><span data-c="drops"></span></div>
      <div class="cl-stage" data-c="stage">
        <p data-c="noStage" hidden>${tr('Ton coureur ne peut pas être dessiné sur cet appareil.')}</p>
        <button type="button" class="cl-turn" data-c="turnLeft" aria-label="${tr('Tourner le coureur vers la gauche')}">‹</button>
        <button type="button" class="cl-turn" data-c="turnRight" aria-label="${tr('Tourner le coureur vers la droite')}">›</button>
      </div>
      <button type="button" class="cl-shine" data-c="buy"></button>
      <button type="button" class="cl-shine" data-c="choose"></button>
    </section>
    <section class="cl-card cl-pieces" aria-labelledby="cl-pieces-title">
      <h3 id="cl-pieces-title" data-c="slotTitle"></h3>
      <div class="cl-parts" role="group" data-c="parts"></div>
      <div class="cl-grid" data-c="pieces"></div>
      <div class="cl-pager" data-c="pager"><button type="button" data-c="prev" aria-label="${tr('Pièces précédentes')}">‹</button><span data-c="page"></span><button type="button" data-c="next" aria-label="${tr('Pièces suivantes')}">›</button></div>
      <p class="cl-note">${tr('Une pièce à chaque niveau. Les défis en cachent d’autres.')}</p>
    </section>
  </div>
  <div class="cl-choice" data-c="choice">
    <p>${tr('Une pièce au choix. Les deux autres reviendront.')}</p>
    <div class="cl-offers" data-c="offers"></div>
    <p class="cl-note" data-c="after"></p>
  </div>
  <div class="cl-challenges" data-c="challenges">
    <div class="cl-wall" data-c="wall"></div>
    <aside class="cl-card cl-detail" aria-live="polite" data-c="detail"></aside>
  </div>
</div>`;

const PER_PAGE = CLOSET_PER_PAGE;

export function setupClosetScreen(deps: ClosetDeps) {
  const dialog = document.createElement('dialog');
  dialog.className = 'closet-screen';
  dialog.setAttribute('aria-labelledby', 'cl-title');
  dialog.innerHTML = TEMPLATE;
  document.body.append(dialog);
  const el = <T extends HTMLElement = HTMLElement>(k: string) => dialog.querySelector<T>(`[data-c="${k}"]`)!;
  const node = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
    const n = document.createElement(tag);
    n.className = cls;
    n.textContent = text;
    return n;
  };
  const button = (cls: string, act: () => void) => {
    const b = node('button', cls);
    b.type = 'button';
    b.addEventListener('click', act);
    return b;
  };
  const dot = (swatch: string | undefined) => {
    const d = node('i', 'cl-dot');
    if (swatch) d.style.background = swatch;
    return d;
  };

  let view: ClosetTab | 'choice' = 'outfit';
  let slot: Slot = 'jersey';
  let page = 0;
  /** La case « Casque chrono » est ouverte. */
  let group = false;
  const openGroup = (open: boolean) => {
    endTrial();
    group = open;
    page = 0;
    render();
  };
  /** La pièce à vendre essayée, et « Acheter » touché une fois. */
  let trying: string | undefined;
  let confirming = false;
  const endTrial = () => {
    trying = undefined;
    confirming = false;
  };
  let selected: string | undefined;
  let stage: Promise<ClosetStage | undefined> | undefined;
  const turn = new ClosetTurn((degrees) => {
    el('stage').dataset.turn = String(degrees);
    void stage?.then((s) => s?.turn(degrees));
  });
  const arrows = [el('turnLeft'), el('turnRight')];

  function openStage() {
    if (stage) return;
    // Un canevas neuf à chaque ouverture : un canevas garde le contexte 3D qu'on a libéré.
    const canvas = document.createElement('canvas');
    el('stage').prepend(canvas);
    el('noStage').hidden = true;
    for (const arrow of arrows) arrow.hidden = false;
    const c = deps.content();
    stage = deps.stage(canvas, c.outfit, c.sport, c.figure).catch(() => {
      canvas.remove();
      el('noStage').hidden = false;
      for (const arrow of arrows) arrow.hidden = true;
      return undefined;
    });
  }

  function closeStage() {
    void stage?.then((s) => s?.dispose());
    stage = undefined;
    turn.reset();
    delete el('stage').dataset.turn;
    el('stage').querySelector('canvas')?.remove();
  }

  function renderOutfit(c: ClosetContent) {
    // L'emplacement regardé n'existe pas toujours dans la tenue de ce sport (un cadre en course) : on revient au maillot.
    if (!slotsOf(c.sport).includes(slot)) slot = 'jersey';
    slot = shownSlot(slot, c.outfit);
    el('slots').replaceChildren(
      ...menuSlots(c.owned, c.sport).map((s) => {
        const b = button('cl-slot', () => {
          endTrial();
          slot = s.slot;
          page = 0;
          group = false;
          render();
        });
        b.setAttribute('aria-pressed', String(s.slot === menuSlotOf(slot)));
        b.dataset.slot = s.slot;
        b.append(node('span', '', s.label), node('small', '', String(s.count)));
        return b;
      }),
    );
    el('level').textContent = tr('Niveau {level}', { level: c.level.level });
    paintDropsBalance(el('drops'), c.balance);
    const tried = c.shop.find((p) => p.id === trying && p.slot === slot);
    if (!tried) endTrial();
    const buy = tried && buyButton(tried, c.balance, confirming);
    el('buy').hidden = !buy;
    el('buy').textContent = buy?.label ?? '';
    el<HTMLButtonElement>('buy').disabled = buy ? !buy.enabled : true;
    el('choose').hidden = !c.pending || !!buy;
    el('choose').textContent = c.pending ? `${choicesLabel(c.pending.count)} ›` : '';
    el('slotTitle').textContent = slotLabel(menuSlotOf(slot), c.sport);
    const parts = subSlots(slot, c.sport, c.outfit);
    el('parts').hidden = !parts.length;
    el('parts').setAttribute('aria-label', el('slotTitle').textContent!);
    el('parts').replaceChildren(
      ...parts.map((x) => {
        const b = button('cl-pill', () => {
          endTrial();
          slot = x.slot;
          page = 0;
          group = false;
          render();
        });
        b.textContent = x.label;
        b.dataset.part = x.slot;
        b.setAttribute('aria-pressed', String(x.pressed));
        return b;
      }),
    );
    const mine = slotCells(c.owned, slot, group, c.record, c.shop);
    const pages = Math.ceil(mine.length / PER_PAGE);
    page = Math.min(page, pages - 1);
    el('pieces').replaceChildren(
      ...mine.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map((cell) => {
        if (cell.kind === 'back') {
          const b = button('cl-piece', () => openGroup(false));
          b.dataset.piece = 'groupe-retour';
          b.append(node('span', '', backLabel()));
          return b;
        }
        const record = slot === 'jersey' && c.record && c.outfit[RECORD_CHOICE] === 'on' ? RECORD_PIECE[c.record] : undefined;
        const wornId = record ?? (c.outfit[slot] && pieceById(c.outfit[slot]!)?.slot === slot ? c.outfit[slot] : undefined);
        if (cell.kind === 'group') {
          const face = groupFace(cell.members, wornId);
          const on = face.id === wornId;
          const b = button('cl-piece', () => openGroup(true));
          b.setAttribute('aria-pressed', String(on));
          b.dataset.piece = 'groupe-chrono';
          b.append(dot(swatchOf(face)), node('span', '', groupLabel()));
          if (on) b.append(node('small', '', tr('Porté')));
          return b;
        }
        const p = cell.piece;
        const worn = wornId === p?.id;
        const forSale = p && c.shop.includes(p) ? p : undefined;
        const b = button(`cl-piece${forSale && forSale === tried ? ' cl-trying' : ''}`, () => {
          if (forSale) {
            trying = forSale.id;
            confirming = false;
          } else {
            endTrial();
            deps.wear(slot, p?.id);
          }
          render();
        });
        b.setAttribute('aria-pressed', String(worn));
        b.dataset.piece = p?.id ?? 'origine';
        b.append(dot(p ? swatchOf(p) : ORIGIN_SWATCH[slot]), node('span', '', p?.name ?? originLabel(slot)));
        if (forSale) b.append(node('small', 'cl-price', dropsLabel(forSale.price!)));
        else if (worn || p?.from === 'challenge') b.append(node('small', '', worn ? tr('Porté') : tr('Défi')));
        return b;
      }),
    );
    el('pager').hidden = pages < 2;
    el('page').textContent = `${page + 1} / ${pages}`;
    el<HTMLButtonElement>('prev').disabled = page === 0;
    el<HTMLButtonElement>('next').disabled = page >= pages - 1;
    el('figure').dataset.figure = c.figure;
    el('figure').replaceChildren(
      ...figureChoices(c.figure).map((f) => {
        const b = button('', () => {
          if (f.pressed) return;
          confirming = false;
          deps.chooseFigure(f.figure);
          render();
        });
        b.textContent = f.label;
        b.dataset.figure = f.figure;
        b.setAttribute('aria-pressed', String(f.pressed));
        return b;
      }),
    );
    openStage();
    // Le coureur porte la pièce essayée, sans qu'elle soit enregistrée.
    const shown = tried ? outfitWith(c.outfit, tried.slot, tried) : c.outfit;
    void stage?.then((s) => {
      s?.paint(withRecordJersey(shown, c.record));
      s?.setFigure(c.figure).catch(() => {}); // le personnage d'avant reste montré
    });
  }

  function renderChoice(pending: NonNullable<ClosetContent['pending']>) {
    el('offers').replaceChildren(
      ...pending.offer.map((p) => {
        const card = node('article', 'cl-card cl-offer');
        const take = button('cl-shine', () => {
          deps.choose(pending.level, p.id);
          slot = p.slot;
          page = 0;
          view = deps.content().pending ? 'choice' : 'outfit';
          render();
        });
        take.textContent = tr('Je la prends');
        take.dataset.piece = p.id;
        card.append(dot(swatchOf(p)), node('b', '', p.name), node('span', '', slotLabel(p.slot, deps.content().sport)), take);
        return card;
      }),
    );
    el('after').textContent = pending.count > 1 ? tr('Encore {n} après celle-ci.', { n: choicesLabel(pending.count - 1) }) : '';
  }

  const cardNode = (card: ChallengeCard) => {
    const b = button(`cl-defi cl-${card.kind}`, () => {
      selected = card.id;
      render();
    });
    b.dataset.defi = card.id;
    b.setAttribute('aria-pressed', String(card.id === selected));
    b.setAttribute('aria-label', card.kind === 'done' ? `${card.title}, ${card.line}` : tr('Défi caché : {line}', { line: card.line }));
    if (card.swatch) b.append(dot(card.swatch));
    b.append(node('b', '', card.title), node('span', 'cl-line', card.line));
    if (card.progress) {
      const bar = node('i', 'cl-bar');
      const fill = node('i');
      fill.style.width = `${Math.round(card.progress.share * 100)}%`;
      bar.append(fill);
      b.append(bar, node('small', '', card.progress.label));
    }
    return b;
  };

  function renderChallenges(c: ClosetContent) {
    const cards = c.challenges.map(challengeCard);
    selected ??= (cards.find((x) => x.kind === 'hinted') ?? cards[0])?.id;
    const summary = node('div', 'cl-summary');
    summary.append(node('b', '', tr('{count} réussis', { count: doneCount(c.challenges) })), node('span', '', tr('Chacun donne des points et une pièce qu’on n’obtient pas autrement.')));
    el('wall').replaceChildren(...cards.map(cardNode), summary);
    const card = cards.find((x) => x.id === selected);
    el('detail').replaceChildren(
      ...(card ? [node('b', '', card.title), node('p', '', card.line), ...(card.progress ? [node('strong', '', card.progress.label)] : []), ...card.detail.map((t) => node('span', '', t))] : []),
    );
  }

  function render() {
    const c = deps.content();
    if (view === 'choice' && !c.pending) view = 'outfit';
    dialog.dataset.view = view;
    el('title').textContent = view === 'choice' ? tr('Niveau {level}', { level: c.pending!.level }) : view === 'outfit' ? tr('Vestiaire') : tr('Défis');
    el('back').textContent = view === 'choice' ? tr('‹ Plus tard') : tr('‹ Progression');
    el('tabChallenges').textContent = tr('Défis · {count}', { count: doneCount(c.challenges) });
    el('tabOutfit').setAttribute('aria-pressed', String(view === 'outfit'));
    el('tabChallenges').setAttribute('aria-pressed', String(view === 'challenges'));
    if (view === 'outfit') renderOutfit(c);
    else if (view === 'choice') renderChoice(c.pending!);
    else renderChallenges(c);
  }

  const show = (next: typeof view) => {
    view = next;
    render();
  };
  el('back').addEventListener('click', () => (view === 'choice' ? show('outfit') : dialog.close()));
  el('tabOutfit').addEventListener('click', () => (deps.openOutfit?.() ? dialog.close() : show('outfit')));
  el('tabChallenges').addEventListener('click', () => show('challenges'));
  el('choose').addEventListener('click', () => show('choice'));
  el('buy').addEventListener('click', () => {
    const c = deps.content();
    const piece = c.shop.find((p) => p.id === trying);
    if (!piece) return;
    const press = pressBuy(confirming, piece.price!, c.balance);
    confirming = press.armed;
    if (press.buy) {
      deps.buy(piece.id);
      endTrial();
    }
    render();
  });
  el('prev').addEventListener('click', () => {
    confirming = false;
    page--;
    render();
  });
  el('next').addEventListener('click', () => {
    confirming = false;
    page++;
    render();
  });
  el('turnLeft').addEventListener('click', () => turn.step(-1));
  el('turnRight').addEventListener('click', () => turn.step(1));
  const mirror = el('stage');
  mirror.addEventListener('pointerdown', (e) => {
    // Une flèche garde son appui : le capturer ici avalerait son clic.
    if (e.button !== 0 || (e.target as Element).closest('button')) return;
    mirror.setPointerCapture(e.pointerId);
    turn.press(e.pointerId, e.clientX);
  });
  mirror.addEventListener('pointermove', (e) => turn.move(e.pointerId, e.clientX));
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) mirror.addEventListener(type, (e) => turn.release(e.pointerId));
  dialog.addEventListener('keydown', (e) => {
    if (view !== 'outfit' || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    turn.step(e.key === 'ArrowLeft' ? -1 : 1);
  });
  dialog.addEventListener('close', () => {
    endTrial();
    closeStage();
  });
  // La sortie peut démarrer d'elle-même (au pédalage) : l'écran ne reste pas par-dessus.
  addEventListener('hashchange', () => dialog.open && dialog.close());

  return {
    get open() {
      return dialog.open;
    },
    show(tab: ClosetTab) {
      view = tab;
      group = false;
      if (!dialog.open) dialog.showModal();
      render();
    },
    /** Le carnet ou la tenue ont changé (autre appareil) : l'écran ouvert suit. */
    refresh() {
      if (dialog.open) render();
    },
  };
}
