import { tr } from '../../shared/i18n/tr';
import './progress.css';
import type { RideGains } from '../../domain/progress/overview';
import { levelMedal } from './level-ring';
import { dropsEarned, gainLines, highlightText, levelTitle, number, toNext, type CourseName } from './progress-text';

/**
 * Les points dans le récapitulatif (docs/design/progression.md) : sur grand écran, une colonne à droite (maquette A) avec
 * le niveau, le détail et les faits marquants ; sur téléphone, un bandeau (maquette D) avec le premier fait, le reste sous
 * « Détail ». Le même contenu dans les deux cas : la feuille de style choisit ce qui se voit.
 */

// Gabarit statique : les noms et les nombres sont posés ensuite par textContent.
const TEMPLATE = `
<div class="rp-hero">
  <div class="lv-medal" data-p="medal"></div>
  <div class="rp-score">
    <span class="rp-up" data-p="up" hidden>${tr('Nouveau niveau !')}</span>
    <b class="rp-points" data-p="points"></b>
    <span class="rp-next"><span class="rp-word">${tr('points ·')} </span><span data-p="next"></span></span>
    <b class="rp-drops" data-p="drops" hidden></b>
  </div>
  <div class="rp-level">
    <b data-p="title"></b>
    <span class="lv-bar" aria-hidden="true"><span data-p="fill"></span></span>
    <span data-p="nextShort"></span>
  </div>
</div>
<ul class="rp-gains" data-p="gains"></ul>
<p class="rp-label">${tr('Faits marquants')}</p>
<ul class="rp-feats" data-p="feats"></ul>
<button type="button" class="rp-more" data-p="more" aria-expanded="false">${tr('Détail')}</button>`;

/** `credits` : les gouttes gagnées par cette sortie, pour la boutique du vestiaire. */
export function renderRecapProgress(host: HTMLElement, data: RideGains, courseName: CourseName, credits: number): void {
  host.innerHTML = TEMPLATE;
  const el = (k: string) => host.querySelector<HTMLElement>(`[data-p="${k}"]`)!;
  const { level } = data;
  el('medal').innerHTML = levelMedal(level); // dessin issu de nos seuls nombres
  el('up').hidden = !data.levelUp;
  el('points').textContent = `+${number(data.points)}`;
  el('next').textContent = toNext(level);
  const drops = dropsEarned(credits);
  el('drops').hidden = !drops;
  el('drops').textContent = drops ?? '';
  el('title').textContent = levelTitle(level, data.levelUp);
  el('fill').style.width = `${Math.round((level.into / level.span) * 100)}%`;
  el('nextShort').textContent = toNext(level);

  const item = (cls: string, ...parts: [string, string][]) => {
    const li = document.createElement('li');
    li.className = cls;
    for (const [tag, text] of parts) {
      const node = document.createElement(tag);
      node.textContent = text;
      li.append(node);
    }
    return li;
  };
  const lines = gainLines(data.gains);
  el('gains').replaceChildren(...lines.map((l) => item('', ['span', l.label], ['b', `+${number(l.points)}`])));
  el('gains').hidden = !lines.length;
  el('feats').replaceChildren(
    ...data.highlights.map((h) => {
      const { title, detail } = highlightText(h, courseName);
      return item(h.kind === 'record' ? 'rp-strong' : '', ['b', title], ['span', detail]);
    }),
  );

  const more = el('more');
  more.addEventListener('click', () => {
    const open = host.classList.toggle('open');
    more.textContent = open ? tr('Fermer') : tr('Détail');
    more.setAttribute('aria-expanded', String(open));
  });
  host.classList.remove('open');
}
