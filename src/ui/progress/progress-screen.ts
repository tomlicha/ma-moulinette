import { tr } from '../../shared/i18n/tr';
import './progress.css';
import './climb.css';
import type { ChallengeState } from '../../domain/progress/challenges/challenges';
import { climbOf, STAGE_FROM, STAGES, type Climb } from '../../domain/progress/climb';
import type { Overview } from '../../domain/progress/overview';
import { POWER_WINDOWS, SCORE } from '../../domain/progress/score';
import type { Paints, Piece } from '../../domain/progress/wardrobe/pieces';
import { climbLayout, type Box } from './climb-layout';
import { climbScene } from './climb-scene';
import { dayHeights, pointsLeft, STAGE_NAME, STAGE_SHORT, WEEK_DAYS } from './climb-text';
import { challengeCard, swatchOf } from './closet-model';
import { pieceArt } from './piece-art';
import { kilometres, nth, number, rideLine, type CourseName, WINDOW_LABEL } from './progress-text';
import { setupRewardView } from './reward-view';

/**
 * L'écran Progression (docs/design/progression.md), ouvert depuis le niveau sur l'accueil : la montée. La route dit où l'on
 * en est dans le niveau, les bornes les niveaux qui viennent, le panneau la prochaine pièce rare, la montgolfière un défi
 * caché ; la barre du bas ouvre la semaine, les sorties, les records et le barème. Une boîte de dialogue plein écran, sans
 * défilement.
 */

/** Sorties listées au plus ; la feuille de style en montre moins sur un écran bas. */
export const RIDES_SHOWN = 6;

const RULES: [string, string][] = [
  [tr('Effort : une heure à ta FTP'), '100'],
  [tr('Séance faite le jour prévu'), `+${SCORE.planned}`],
  [tr('Tous les blocs tenus'), `+${SCORE.blocks}`],
  [tr('Record de puissance, dès la {nth} sortie', { nth: nth(SCORE.recordsFromRide) }), `+${SCORE.record}`],
  [tr('Parcours bouclé la première fois'), `+${SCORE.loop}`],
  [tr('{n} minutes à plusieurs, par jour', { n: SCORE.togetherS / 60 }), `+${SCORE.together}`],
];

type Panel = 'week' | 'rides' | 'records' | 'rules' | 'summit' | 'riddle' | 'reward';

// Gabarit statique : les noms de séance et les nombres sont posés ensuite par textContent.
const TEMPLATE = `
<div class="cb" tabindex="-1" autofocus>
  <div class="cb-scene" data-p="scene"></div>
  <div class="cb-safe" data-p="safe"></div>
  <div class="cb-front" data-p="front">
    <h2 id="pg-title" class="pg-sr">${tr('Progression')}</h2>
    <button type="button" class="cb-back" data-p="back" aria-label="${tr('Accueil')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 L8 12 L15 19"/></svg></button>
    <div class="cb-nav" data-p="nav">
      <button type="button" data-p="outfit">${tr('Vestiaire')}<i class="pg-count" data-p="count" hidden></i></button>
      <button type="button" data-p="challenges">${tr('Défis')}</button>
      <button type="button" data-p="rider">${tr('Ta fiche')}<span data-p="brief"></span></button>
    </div>
    <section class="cb-level" data-p="level">
      <div class="cb-name"><b data-p="number"></b><div><span>${tr('Niveau')}</span><i data-p="stage"></i><small data-p="total"></small></div></div>
      <div class="cb-bar"><span data-p="bar"></span></div>
      <p class="cb-left"><span>${tr('Encore')} <b data-p="left"></b></span><span data-p="into"></span></p>
      <ol class="cb-stages" data-p="stages"></ol>
    </section>
    <button type="button" class="cb-next" data-p="next"><b data-p="nextTitle"></b><span class="cb-swatches" data-p="swatches"></span><span class="cb-foot"><span data-p="nextFoot"></span><em data-p="nextGo"></em></span></button>
    <button type="button" class="cb-summit" data-p="summit"><span>${tr('Sommet')}</span><b data-p="summitLevel"></b><small>${tr('Pièce rare')}</small></button>
    <button type="button" class="cb-balloon" data-p="balloon" aria-label="${tr('Défi caché : lire l’énigme')}">
      <svg viewBox="0 0 64 90" aria-hidden="true"><path class="cb-envelope" d="M32 2 C52 2 62 17 62 31 C62 46 46 58 39 66 L25 66 C18 58 2 46 2 31 C2 17 12 2 32 2 Z"/><path class="cb-seams" d="M32 3 C20 12 16 26 18 36 C20 50 26 60 28 65 M32 3 C44 12 48 26 46 36 C44 50 38 60 36 65"/><circle cx="32" cy="31" r="15"/><text x="32" y="40" text-anchor="middle">?</text><path class="cb-ropes" d="M26 66 L27 77 M38 66 L37 77"/><path class="cb-basket" d="M24 76 L40 76 L38 87 L26 87 Z"/></svg>
    </button>
    <div class="cb-dock" data-p="dock">
      <button type="button" data-open="week"><span><small>${tr('Semaine')}</small><b data-p="weekPoints"></b><em>${tr('points')}</em></span><i class="cb-mini" data-p="mini" aria-hidden="true"></i></button>
      <button type="button" data-open="rides"><span><small>${tr('Dernière sortie')}</small><b data-p="lastTitle"></b><em data-p="distance"></em></span><strong class="pg-points" data-p="lastPoints"></strong></button>
      <button type="button" data-open="records"><span><small>${tr('Record 20 min')}</small><b data-p="best"></b><em>${tr('sur 90 jours')}</em></span></button>
      <button type="button" class="cb-earn" data-open="rules">${tr('Gagner des points')}</button>
    </div>
  </div>
  <section class="cb-panel" data-p="panel" tabindex="-1" aria-labelledby="cb-panel-title" hidden>
    <header><h3 id="cb-panel-title" data-p="panelTitle"></h3><button type="button" data-p="close">${tr('Fermer')}</button></header>
    <div data-panel="week"><ol class="cb-week" data-p="week"></ol><p data-p="weekSum"></p></div>
    <div data-panel="rides"><ul class="cb-rides" data-p="rides"></ul><p data-p="empty">${tr('Ta prochaine sortie à vélo apparaîtra ici avec ses points.')}</p></div>
    <div data-panel="records">
      <table class="cb-records">
        <thead><tr><th scope="col"><span class="pg-sr">${tr('Durée')}</span></th><th scope="col">${tr('90 jours')}</th><th scope="col">${tr('Toujours')}</th></tr></thead>
        <tbody data-p="records"></tbody>
      </table>
    </div>
    <div data-panel="rules"><ul class="cb-rules" data-p="rules"></ul><p>${tr('Au-delà de {points} points d’effort par jour, le reste compte au quart.', { points: SCORE.effortPerDay })}</p></div>
    <div data-panel="summit" class="cb-card cb-rare"><b>${tr('Pièce rare')}</b><span data-p="rare"></span></div>
    <div data-panel="riddle" class="cb-card cb-riddle"><b aria-hidden="true">?</b><p data-p="riddle"></p><strong data-p="riddleProgress"></strong><button type="button" data-p="wall">${tr('Tous les défis')}</button></div>
  </section>
  <section class="cb-reward" data-p="reward" tabindex="-1" aria-labelledby="cb-reward-title" hidden>
    <button type="button" class="cb-reward-close" data-p="rewardClose">${tr('Fermer')}</button>
    <div><h3 id="cb-reward-title" data-w="title"></h3><p data-w="lead"></p></div>
    <div class="cb-offers" data-w="offers"></div>
    <button type="button" class="cb-cta" data-w="cta"></button>
  </section>
</div>`;

export interface ProgressScreenDeps {
  /** Ouvre la fiche du coureur (masse, FTP, zones), par-dessus. */
  openRider: () => void;
  /** Ouvre le vestiaire ou le mur des défis, par-dessus. */
  openCloset: (tab: 'outfit' | 'challenges') => void;
  /** Prend la pièce d'un niveau qui attend son choix ; l'écran est rempli à nouveau avant le retour. */
  choose: (level: number, pieceId: string) => void;
}

export interface ProgressScreenContent {
  overview: Overview;
  courseName: CourseName;
  /** « 200 W · 80 kg ». */
  riderBrief: string;
  /** La tenue portée, pour le coureur de la route. */
  paints: Paints;
  /** Le premier niveau qui attend un choix, ses pièces, et combien de niveaux attendent. */
  pending: { count: number; level: number; offer: readonly Piece[] } | undefined;
  /** Les pièces proposées au niveau qui vient. */
  nextOffer: readonly Piece[];
  /** Le défi caché de la montgolfière. */
  teaser: ChallengeState | undefined;
}

export function setupProgressScreen(deps: ProgressScreenDeps) {
  const dialog = document.createElement('dialog');
  dialog.className = 'progress-screen';
  dialog.setAttribute('aria-labelledby', 'pg-title');
  dialog.innerHTML = TEMPLATE;
  document.body.append(dialog);
  const el = (k: string) => dialog.querySelector<HTMLElement>(`[data-p="${k}"]`)!;
  const root = dialog.querySelector<HTMLElement>('.cb')!;
  const node = (tag: string, text = '', cls = '') => {
    const n = document.createElement(tag);
    n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };

  let content: ProgressScreenContent | undefined;
  let panel: Panel | undefined;
  let opener: HTMLElement | undefined;

  el('rules').replaceChildren(
    ...RULES.map(([label, points]) => {
      const li = node('li');
      li.append(node('span', label), node('b', points));
      return li;
    }),
  );

  /** Dessine le paysage à la taille de l'écran et pose chaque chose à sa place. */
  function place() {
    if (!content || !dialog.open) return;
    const width = root.clientWidth;
    const height = root.clientHeight;
    if (!width || !height) return;
    // La zone sûre, mesurée : ses marges sont celles que l'appareil réserve.
    const safe = el('safe');
    const insets = { top: safe.offsetTop, left: safe.offsetLeft, right: width - safe.offsetLeft - safe.offsetWidth, bottom: height - safe.offsetTop - safe.offsetHeight };
    const climb = climbOf(content.overview.level);
    const layout = climbLayout({ width, height, insets }, climb);
    root.classList.toggle('compact', layout.compact);
    root.classList.toggle('night', climb.stage === 'clouds');
    el('scene').innerHTML = climbScene(layout, climb.stage, content.paints); // dessin issu de nos seuls nombres
    const put = (k: string, box: Partial<Box>) => {
      const s = el(k).style;
      if (box.x !== undefined) s.left = `${box.x}px`;
      if (box.y !== undefined) s.top = `${box.y}px`;
      if (box.w !== undefined) s.width = `${box.w}px`;
      if (box.h !== undefined) s.height = `${box.h}px`;
    };
    put('level', { x: layout.level.x, y: layout.level.y, w: layout.level.w });
    put('next', layout.next);
    put('summit', layout.summit);
    put('balloon', layout.balloon);
    put('dock', layout.dock);
    const edge = layout.compact ? 4 : 0;
    put('back', { x: layout.dock.x + edge, y: layout.nav.top });
    el('nav').style.top = `${layout.nav.top}px`;
    el('nav').style.right = `${width - layout.dock.x - layout.dock.w + edge}px`;
  }

  function renderLevel(c: ProgressScreenContent, climb: Climb) {
    const { level, total } = c.overview;
    el('number').textContent = String(climb.level);
    el('level').setAttribute('aria-label', tr('Niveau {level}, {stage}, encore {left}', { level: climb.level, stage: STAGE_NAME[climb.stage], left: pointsLeft(level.span - level.into) }));
    el('stage').textContent = STAGE_NAME[climb.stage];
    el('total').textContent = tr('{total} points au total', { total: number(total) });
    el('bar').style.width = `${Math.round(climb.share * 100)}%`;
    el('left').textContent = pointsLeft(level.span - level.into);
    el('into').textContent = `${number(level.into)} / ${number(level.span)}`;
    const current = STAGES.indexOf(climb.stage);
    el('stages').replaceChildren(
      ...STAGES.map((stage, i) => {
        const li = node('li', `${STAGE_SHORT[stage]} ${STAGE_FROM[stage]}`, i < current ? 'passed' : i === current ? 'here' : '');
        if (i === current) li.setAttribute('aria-current', 'step');
        return li;
      }),
    );
  }

  function renderNext(c: ProgressScreenContent, climb: Climb) {
    const choosing = !!c.pending;
    const level = c.pending?.level ?? climb.next;
    const offer = c.pending?.offer ?? c.nextOffer;
    const next = el('next') as HTMLButtonElement;
    next.disabled = !offer.length;
    next.classList.toggle('choosing', choosing);
    next.setAttribute('aria-label', choosing ? tr('Niveau {level} : choisir ta pièce', { level }) : tr('Niveau {level} : voir les pièces', { level }));
    // Un choix en retard peut porter sur un vieux niveau : la carte, posée devant la borne suivante, ne le met pas en titre.
    el('nextTitle').textContent = choosing ? tr('À toi de choisir') : tr('Niveau {level}', { level });
    el('swatches').replaceChildren(
      ...offer.map((piece) => {
        const i = node('i');
        i.innerHTML = pieceArt(piece); // dessin issu de notre catalogue
        i.style.setProperty('--piece', swatchOf(piece));
        return i;
      }),
    );
    const count = c.pending?.count ?? 0;
    el('nextFoot').textContent = !offer.length ? tr('Toutes les pièces sont à toi') : choosing ? (count > 1 ? tr('{n} pièces à choisir', { n: count }) : tr('1 pièce à choisir')) : tr('1 pièce au choix');
    el('nextGo').textContent = !offer.length ? '' : choosing ? tr('Choisir ›') : tr('Voir de près ›');
  }

  function renderDock(c: ProgressScreenContent) {
    const o = c.overview;
    el('weekPoints').textContent = `+${number(o.weekPoints)}`;
    el('mini').replaceChildren(
      ...dayHeights(o.weekDays).map((share) => {
        const bar = node('i', '', share ? 'ridden' : '');
        bar.style.height = `${Math.max(8, Math.round(share * 100))}%`;
        return bar;
      }),
    );
    const last = o.recent[0];
    el('lastTitle').textContent = last ? rideLine(last, c.courseName).title : tr('Aucune pour l’instant');
    el('lastPoints').hidden = !last;
    el('lastPoints').textContent = last ? `+${number(last.points)}` : '';
    el('distance').textContent = tr('{distance} au carnet', { distance: kilometres(o.distanceM) });
    const best = o.bestRecent.s1200;
    el('best').textContent = best === undefined ? '–' : `${number(best)} W`;
  }

  function renderPanels(c: ProgressScreenContent, climb: Climb) {
    const o = c.overview;
    const heights = dayHeights(o.weekDays);
    el('week').replaceChildren(
      ...o.weekDays.map((points, i) => {
        const li = node('li', '', points ? 'ridden' : '');
        const bar = node('i');
        bar.style.height = `${Math.max(3, Math.round(heights[i]! * 100))}%`;
        const day = node('span', WEEK_DAYS[i]!.slice(0, 1));
        day.title = WEEK_DAYS[i]!;
        li.append(node('b', points ? `+${number(points)}` : ''), bar, day);
        return li;
      }),
    );
    el('weekSum').textContent = tr('{total} points au total · {distance} au carnet', { total: number(o.total), distance: kilometres(o.distanceM) });
    el('rides').replaceChildren(
      ...o.recent.slice(0, RIDES_SHOWN).map((s) => {
        const { title, detail } = rideLine(s, c.courseName);
        const li = node('li');
        const text = node('div');
        text.append(node('b', title), node('span', detail));
        li.append(text, node('strong', `+${number(s.points)}`, 'pg-points'));
        return li;
      }),
    );
    el('empty').hidden = o.recent.length > 0;
    el('records').replaceChildren(
      ...POWER_WINDOWS.map((w) => {
        const tr = node('tr');
        const th = node('th', WINDOW_LABEL[w]);
        th.setAttribute('scope', 'row');
        const watts = (x: number | undefined) => node('td', x === undefined ? '–' : `${number(x)} W`);
        tr.append(th, watts(o.bestRecent[w]), watts(o.bestEver[w]));
        return tr;
      }),
    );
    el('rare').textContent = tr('Au niveau {level}, tu choisis une pièce plus rare parmi trois : un métal, un motif.', { level: climb.summit });
    const teaser = c.teaser && challengeCard(c.teaser);
    el('riddle').textContent = teaser?.line ?? '';
    el('riddleProgress').textContent = teaser?.progress?.label ?? '';
  }

  const TITLE: Record<Exclude<Panel, 'reward'>, (c: ProgressScreenContent) => string> = {
    week: (c) => tr('+{points} points cette semaine', { points: number(c.overview.weekPoints) }),
    rides: () => tr('Mes sorties'),
    records: () => tr('Records de puissance'),
    rules: () => tr('Gagner des points'),
    summit: (c) => tr('Sommet · niveau {level}', { level: climbOf(c.overview.level).summit }),
    riddle: () => tr('Défi caché'),
  };

  /** Montre le panneau demandé, ou la montée seule ; le reste de l'écran se tait derrière. */
  function showPanel() {
    el('front').toggleAttribute('inert', panel !== undefined);
    el('reward').hidden = panel !== 'reward';
    el('panel').hidden = panel === undefined || panel === 'reward';
    for (const part of dialog.querySelectorAll<HTMLElement>('[data-panel]')) part.hidden = part.dataset.panel !== panel;
    if (panel === 'reward') fillReward();
    else if (panel && content) el('panelTitle').textContent = TITLE[panel](content);
  }

  function open(next: Panel, from: HTMLElement) {
    panel = next;
    opener = from;
    showPanel();
    el(next === 'reward' ? 'reward' : 'panel').focus({ preventScroll: true });
  }

  function close() {
    if (!panel) return;
    panel = undefined;
    showPanel();
    opener?.focus({ preventScroll: true });
  }

  const reward = setupRewardView(el('reward'), {
    take(level, pieceId) {
      deps.choose(level, pieceId);
      // Un autre niveau attend peut-être : l'écran reste, avec ses trois pièces.
      if (content?.pending) fillReward();
      else close();
    },
    done: close,
  });

  function fillReward() {
    if (!content) return;
    const { level } = content.overview;
    reward.show({
      level: content.pending?.level ?? level.level + 1,
      offer: content.pending?.offer ?? content.nextOffer,
      choosing: !!content.pending,
      left: level.span - level.into,
    });
  }

  for (const button of dialog.querySelectorAll<HTMLElement>('[data-open]')) button.addEventListener('click', () => open(button.dataset.open as Panel, button));
  for (const [key, target] of [['next', 'reward'], ['summit', 'summit'], ['balloon', 'riddle']] as const) el(key).addEventListener('click', () => open(target, el(key)));
  el('close').addEventListener('click', close);
  el('rewardClose').addEventListener('click', close);
  el('wall').addEventListener('click', () => deps.openCloset('challenges'));
  el('back').addEventListener('click', () => dialog.close());
  el('rider').addEventListener('click', () => deps.openRider());
  el('outfit').addEventListener('click', () => deps.openCloset('outfit'));
  el('challenges').addEventListener('click', () => deps.openCloset('challenges'));
  // Échap (au clavier) ou le geste de retour ferment d'abord le panneau ouvert.
  const closePanelFirst = (e: Event) => {
    if (!panel) return;
    e.preventDefault();
    close();
  };
  dialog.addEventListener('keydown', (e) => e.key === 'Escape' && closePanelFirst(e));
  dialog.addEventListener('cancel', closePanelFirst);
  dialog.addEventListener('close', () => {
    panel = undefined;
    showPanel();
    el('scene').replaceChildren();
  });
  new ResizeObserver(place).observe(root);
  // La sortie peut démarrer d'elle-même (au pédalage) : l'écran ne reste pas par-dessus.
  addEventListener('hashchange', () => dialog.open && dialog.close());

  function fill(next: ProgressScreenContent) {
    content = next;
    const climb = climbOf(next.overview.level);
    el('count').hidden = !next.pending;
    el('count').textContent = String(next.pending?.count ?? 0);
    el('outfit').setAttribute('aria-label', next.pending ? tr('Vestiaire, {n} à choisir', { n: next.pending.count }) : tr('Vestiaire'));
    el('brief').textContent = next.riderBrief;
    el('summitLevel').textContent = tr('Niveau {level}', { level: climb.summit });
    el('balloon').hidden = !next.teaser;
    renderLevel(next, climb);
    renderNext(next, climb);
    renderDock(next);
    renderPanels(next, climb);
    if (panel && panel !== 'reward') el('panelTitle').textContent = TITLE[panel](next);
    place();
  }

  return {
    get open() {
      return dialog.open;
    },
    /** Remplit l'écran et l'ouvre ; déjà ouvert, il se met à jour. */
    show(next: ProgressScreenContent) {
      if (!dialog.open) {
        panel = undefined;
        showPanel();
        dialog.showModal();
      }
      fill(next);
    },
    setRiderBrief(brief: string) {
      el('brief').textContent = brief;
    },
    /** Se ferme : le garage ouvre son vestiaire à la place. */
    hide: () => dialog.close(),
  };
}
