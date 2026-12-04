import './progress.css';
import type { Overview } from '../../domain/progress/overview';
import { POWER_WINDOWS, SCORE } from '../../domain/progress/score';
import { levelMedal } from './level-ring';
import { kilometres, number, rideLine, toNext, WINDOW_LABEL, type CourseName } from './progress-text';

/**
 * L'écran Progression (docs/design/progression.md), ouvert depuis le niveau sur l'accueil : le niveau, les dernières
 * sorties et leurs points, les records de puissance, et comment on gagne des points. Une boîte de dialogue plein écran,
 * sans défilement ; sur téléphone, le barème prend la place des records à la demande.
 */

/** Sorties listées au plus ; la feuille de style en montre moins sur un écran bas. */
export const RIDES_SHOWN = 6;

const RULES: [string, string][] = [
  ['Effort : une heure à ta FTP', '100'],
  ['Séance faite le jour prévu', `+${SCORE.planned}`],
  ['Tous les blocs tenus', `+${SCORE.blocks}`],
  [`Record de puissance, dès la ${SCORE.recordsFromRide}ᵉ sortie`, `+${SCORE.record}`],
  ['Parcours bouclé la première fois', `+${SCORE.loop}`],
  [`${SCORE.togetherS / 60} minutes à plusieurs, par jour`, `+${SCORE.together}`],
];

// Gabarit statique : les noms de séance et les nombres sont posés ensuite par textContent.
const TEMPLATE = `
<div class="pg" tabindex="-1" autofocus>
  <header class="pg-head">
    <button type="button" class="pg-pill" data-p="back"><span aria-hidden="true">‹</span> Accueil</button>
    <h2 id="pg-title">Progression</h2>
    <p class="pg-week-line"><b data-p="weekLine"></b> cette semaine</p>
    <div class="pg-nav">
      <button type="button" class="pg-pill" data-p="outfit">Vestiaire<i class="pg-count" data-p="count" hidden></i></button>
      <button type="button" class="pg-pill" data-p="challenges">Défis</button>
      <button type="button" class="pg-pill pg-rider" data-p="rider">Ma fiche<span data-p="brief"></span></button>
    </div>
  </header>
  <section class="pg-level" aria-label="Niveau">
    <div class="lv-medal" data-p="medal"></div>
    <b class="pg-total" data-p="total"></b>
    <span class="pg-next" data-p="next"></span>
    <div class="pg-tiles">
      <p>Cette semaine<b data-p="week"></b></p>
      <p>Au carnet<b data-p="distance"></b></p>
    </div>
  </section>
  <section class="pg-card pg-rides" aria-labelledby="pg-rides-title">
    <h3 id="pg-rides-title">Mes sorties</h3>
    <ul data-p="rides"></ul>
    <p class="pg-empty" data-p="empty">Ta prochaine sortie à vélo apparaîtra ici avec ses points.</p>
  </section>
  <div class="pg-side">
    <section class="pg-card pg-records" aria-labelledby="pg-records-title">
      <h3 id="pg-records-title">Records de puissance</h3>
      <table>
        <thead><tr><th scope="col"><span class="pg-sr">Durée</span></th><th scope="col">90 jours</th><th scope="col">Toujours</th></tr></thead>
        <tbody data-p="records"></tbody>
      </table>
    </section>
    <section class="pg-card pg-rules" aria-labelledby="pg-rules-title">
      <h3 id="pg-rules-title">Comment gagner des points</h3>
      <ul data-p="rules"></ul>
      <p>Au-delà de ${SCORE.effortPerDay} points d’effort par jour, le reste compte au quart.</p>
    </section>
    <button type="button" class="pg-toggle" data-p="toggle" aria-expanded="false">Comment gagner des points</button>
  </div>
</div>`;

export interface ProgressScreenDeps {
  /** Ouvre la fiche du coureur (masse, FTP, zones), par-dessus. */
  openRider: () => void;
  /** Ouvre le vestiaire ou le mur des défis, par-dessus. */
  openCloset: (tab: 'outfit' | 'challenges') => void;
}

export interface ProgressScreenContent {
  overview: Overview;
  courseName: CourseName;
  /** « 200 W · 80 kg ». */
  riderBrief: string;
  /** Niveaux dont la pièce reste à choisir. */
  choices: number;
}

export function setupProgressScreen(deps: ProgressScreenDeps) {
  const dialog = document.createElement('dialog');
  dialog.className = 'progress-screen';
  dialog.setAttribute('aria-labelledby', 'pg-title');
  dialog.innerHTML = TEMPLATE;
  document.body.append(dialog);
  const el = (k: string) => dialog.querySelector<HTMLElement>(`[data-p="${k}"]`)!;
  const node = (tag: string, text: string, cls = '') => {
    const n = document.createElement(tag);
    n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };

  el('rules').replaceChildren(
    ...RULES.map(([label, points]) => {
      const li = document.createElement('li');
      li.append(node('span', label), node('b', points));
      return li;
    }),
  );
  const toggle = el('toggle');
  function showRules(open: boolean) {
    dialog.classList.toggle('rules', open);
    toggle.textContent = open ? 'Voir mes records' : 'Comment gagner des points';
    toggle.setAttribute('aria-expanded', String(open));
  }
  toggle.addEventListener('click', () => showRules(!dialog.classList.contains('rules')));
  el('back').addEventListener('click', () => dialog.close());
  el('rider').addEventListener('click', () => deps.openRider());
  el('outfit').addEventListener('click', () => deps.openCloset('outfit'));
  el('challenges').addEventListener('click', () => deps.openCloset('challenges'));
  // La sortie peut démarrer d'elle-même (au pédalage) : l'écran ne reste pas par-dessus.
  addEventListener('hashchange', () => dialog.open && dialog.close());

  function fill({ overview: o, courseName, riderBrief, choices }: ProgressScreenContent) {
    el('count').hidden = !choices;
    el('count').textContent = String(choices);
    el('outfit').setAttribute('aria-label', choices ? `Vestiaire, ${choices} à choisir` : 'Vestiaire');
    el('medal').innerHTML = levelMedal(o.level); // dessin issu de nos seuls nombres
    el('total').textContent = `${number(o.total)} points`;
    el('next').textContent = toNext(o.level);
    el('week').textContent = `+${number(o.weekPoints)}`;
    el('weekLine').textContent = `+${number(o.weekPoints)} points`;
    el('distance').textContent = kilometres(o.distanceM);
    el('brief').textContent = riderBrief;
    el('rides').replaceChildren(
      ...o.recent.slice(0, RIDES_SHOWN).map((s) => {
        const { title, detail } = rideLine(s, courseName);
        const li = document.createElement('li');
        const text = document.createElement('div');
        text.append(node('b', title), node('span', detail));
        li.append(text, node('strong', `+${number(s.points)}`, 'pg-points'));
        return li;
      }),
    );
    el('empty').hidden = o.recent.length > 0;
    el('records').replaceChildren(
      ...POWER_WINDOWS.map((w) => {
        const tr = document.createElement('tr');
        const th = node('th', WINDOW_LABEL[w]);
        th.setAttribute('scope', 'row');
        const watts = (x: number | undefined) => node('td', x === undefined ? '–' : `${number(x)} W`);
        tr.append(th, watts(o.bestRecent[w]), watts(o.bestEver[w]));
        return tr;
      }),
    );
  }

  return {
    get open() {
      return dialog.open;
    },
    /** Remplit l'écran et l'ouvre ; déjà ouvert, il se met à jour. */
    show(content: ProgressScreenContent) {
      fill(content);
      if (dialog.open) return;
      showRules(false);
      dialog.showModal();
    },
    setRiderBrief(brief: string) {
      el('brief').textContent = brief;
    },
  };
}
