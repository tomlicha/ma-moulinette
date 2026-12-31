import { tr } from '../../shared/i18n/tr';
import './update-chip.css';
import type { UpdateState } from '../../app/app-updater';

/**
 * La pastille « Mettre à jour » de l'en-tête de l'accueil : cachée tant que l'application est à jour, elle apparaît quand une
 * nouvelle version attend, et passe en « Mise à jour… » pendant le changement. Son contenu est dans index.html.
 * Sur l'accueil seulement : jamais pendant une sortie. Sur iPhone, seule l'icône reste.
 */
export function setupUpdateChip(button: HTMLButtonElement, onApply: () => void) {
  const label = button.querySelector<HTMLElement>('.update-label');
  button.addEventListener('click', onApply);
  return {
    set(state: UpdateState): void {
      button.hidden = state === 'none';
      button.disabled = state === 'applying';
      if (label) label.textContent = state === 'applying' ? tr('Mise à jour…') : tr('Mettre à jour');
      button.setAttribute('aria-label', state === 'applying' ? tr('Mise à jour en cours') : tr('Nouvelle version disponible, mettre à jour'));
    },
  };
}
