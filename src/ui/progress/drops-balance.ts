import './drops-balance.css';
import { dropsLabel, number } from './progress-text';

/** Le solde, coupé autour de son nombre : dans toutes les langues, le même texte que `dropsLabel`, le nombre mis en grand. */
export function balanceParts(balance: number): { before: string; amount: string; after: string } {
  const label = dropsLabel(balance);
  const amount = number(balance);
  const at = label.indexOf(amount);
  return { before: label.slice(0, at), amount, after: label.slice(at + amount.length) };
}

/** Le dessin d'une goutte d'eau et son reflet. */
const DROP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="db-drop" d="M12 2C12 2 4.5 10.6 4.5 15.2a7.5 7.5 0 0 0 15 0C19.5 10.6 12 2 12 2Z"/><path class="db-glint" d="M8.2 15.4a3.9 3.9 0 0 0 3 3.7"/></svg>';

/**
 * La pastille des gouttes à dépenser (la boutique du vestiaire), au garage et dans « Ta tenue » : une goutte bleue, le
 * nombre en grand, le mot à côté.
 */
export function paintDropsBalance(host: HTMLElement, balance: number): void {
  const { before, amount, after } = balanceParts(balance);
  host.classList.add('drops-balance');
  host.innerHTML = DROP; // dessin constant
  const text = document.createElement('span');
  const big = document.createElement('b');
  big.textContent = amount;
  text.append(before, big, after);
  host.append(text);
}
