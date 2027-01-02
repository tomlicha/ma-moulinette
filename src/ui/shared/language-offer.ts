import './language-offer.css';
import type { Lang } from '../../shared/i18n/lang';

/** Écrite dans la langue proposée, pas dans celle de la page : c'est son lecteur qu'elle vise. */
const WORDS: Readonly<Record<Exclude<Lang, 'fr'>, { ask: string; yes: string; no: string }>> = {
  en: { ask: 'Ma Moulinette speaks English.', yes: 'Use English', no: 'No thanks' },
  de: { ask: 'Ma Moulinette gibt es auf Deutsch.', yes: 'Auf Deutsch', no: 'Nein, danke' },
  es: { ask: 'Ma Moulinette está en español.', yes: 'Usar español', no: 'No, gracias' },
};

/** Proposition à un toucher, qui ne bascule rien toute seule. Une Vue : elle signale le oui ou le non et se retire. */
export function showLanguageOffer(host: HTMLElement, lang: Exclude<Lang, 'fr'>, on: { accept(): void; decline(): void }): void {
  const words = WORDS[lang];
  const box = document.createElement('div');
  box.className = 'language-offer';
  box.lang = lang;
  box.setAttribute('role', 'region');
  box.setAttribute('aria-label', words.ask);
  // Toucher la proposition ne demande pas le plein écran (ui/shared/app-shell.ts).
  box.toggleAttribute('data-no-fullscreen', true);
  const ask = document.createElement('p');
  ask.textContent = words.ask;
  const button = (text: string, choice: 'yes' | 'no', act: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.choice = choice;
    b.textContent = text;
    b.addEventListener('click', () => {
      box.remove();
      act();
    });
    return b;
  };
  box.append(ask, button(words.yes, 'yes', on.accept), button(words.no, 'no', on.decline));
  host.append(box);
  // Au premier plan, au-dessus des voiles de l'accueil (rotation, installation).
  box.popover = 'manual';
  box.showPopover?.();
}
