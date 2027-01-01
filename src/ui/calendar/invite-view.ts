import { tr } from '../../shared/i18n/tr';
import type { InviteRow } from './calendar-model';

/** L'écran « Inviter » du panneau (calendar-panel.ts) : une ligne par rendez-vous. Une Vue : elle écrit et signale. */

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

export function renderInvites(host: HTMLElement, rows: readonly InviteRow[], send: (eventId: string) => void): void {
  if (!rows.length) return host.replaceChildren(el('p', 'cal-empty', tr('Aucun rendez-vous à proposer.')));
  const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-invite]')?.dataset.invite;
  const list = el('ul', 'cal-list');
  list.append(
    ...rows.map((row) => {
      const item = el('li', 'cal-item cal-invite-row');
      item.dataset.invite = row.id;
      item.tabIndex = -1;
      const text = el('div', 'cal-txt');
      // Le jour et l'heure, puis la séance sur ses propres lignes : un long nom ne les écrase pas.
      const what = el('p', 'cal-what');
      what.append(el('b', 'cal-time', row.when));
      text.append(what, el('p', 'cal-invite-name', row.name), el('p', 'cal-sub', row.course));
      const button = el('button', `cal-btn${row.disabled ? ' cal-btn-quiet' : ''}`, row.label);
      button.type = 'button';
      button.disabled = row.disabled;
      button.setAttribute('aria-label', row.aria);
      button.addEventListener('click', () => send(row.id));
      item.append(text, button);
      return item;
    }),
  );
  host.replaceChildren(list);
  if (!focused) return;
  // Le bouton touché ne répond plus : le focus reste sur sa ligne.
  const item = host.querySelector<HTMLElement>(`[data-invite="${CSS.escape(focused)}"]`);
  const button = item?.querySelector('button');
  (button && !button.disabled ? button : item)?.focus();
}
