import { tr } from '../shared/i18n/tr';
import { setVirtualRiders } from '../render/riders/group-formation';
import { byId as $ } from '../ui/shared/dom';

let wired = false;

/**
 * Là où le trainer simulé est proposé (domain/devices/simulator-access.ts) : le curseur « Coureurs virtuels » du menu de la sortie, de 1 à la taille d'un groupe (moi
 * compris). Chargé à la demande : le lancement des autres ne le porte pas.
 */
export function setupVirtualRiders(): void {
  if (wired) return;
  wired = true;
  const input = $<HTMLInputElement>('virtual');
  input.addEventListener('input', () => {
    const count = Number(input.value);
    setVirtualRiders(count);
    $('virtual-out').textContent = count ? `${count}` : tr('aucun');
  });
  $('virtual-row').hidden = false;
}
