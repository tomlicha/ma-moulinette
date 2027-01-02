import { locale, tr } from '../../shared/i18n/tr';
import { byId } from '../shared/dom';

/** La bande d'un tapis simulé : ce qu'il faut pour en régler la vitesse. */
export interface Belt {
  setSpeed(kmh: number): void;
  on(ev: 'state', fn: (state: string) => void): unknown;
}

/** La vitesse de la bande, et l'allure qu'elle fait au kilomètre. */
export const beltLabel = (kmh: number): string => {
  if (!(kmh > 0)) return tr('0 km/h · à l’arrêt');
  const secPerKm = Math.round(3600 / kmh);
  return `${kmh.toLocaleString(locale(), { maximumFractionDigits: 1 })} km/h · ${Math.floor(secPerKm / 60)}:${String(secPerKm % 60).padStart(2, '0')} /km`;
};

let current: Belt | undefined;
let wired = false;

/**
 * Le curseur « Tapis simulé » du menu de la sortie règle la vitesse de la bande branchée ; il n'est là que tant que le
 * tapis simulé l'est. Chargé à la demande, avec le tapis simulé : le lancement ne le porte pas.
 */
export function attachBelt(belt: Belt): void {
  const input = byId<HTMLInputElement>('belt');
  const show = (visible: boolean) => {
    byId('belt-row').hidden = !visible;
    byId('belt-out').textContent = beltLabel(Number(input.value));
  };
  if (!wired) {
    wired = true;
    input.addEventListener('input', () => {
      byId('belt-out').textContent = beltLabel(Number(input.value));
      current?.setSpeed(Number(input.value));
    });
  }
  current = belt;
  belt.setSpeed(Number(input.value));
  show(true);
  belt.on('state', (state) => {
    if (state !== 'disconnected') return;
    if (current === belt) current = undefined;
    show(false);
  });
}
