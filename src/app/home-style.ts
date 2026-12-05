import type { KeyValueStore } from '../shared/util/key-value-store';

/**
 * L'accueil choisi : le garage en 3D, ou l'ancien menu (docs/design/accueil-garage.md). Gardé sur l'appareil seulement :
 * c'est la machine qui peine ou non avec la scène. Un stockage bloqué n'est pas une erreur : le choix vaut pour la session.
 */
export class HomeStyle {
  static readonly KEY = 'mamoulinette.accueil';
  private value = false;
  private readonly listeners: (() => void)[] = [];

  constructor(private readonly store: Pick<KeyValueStore, 'getItem' | 'setItem'>) {
    try {
      this.value = store.getItem(HomeStyle.KEY) === 'classique';
    } catch {
      /* le garage */
    }
  }

  get classic(): boolean {
    return this.value;
  }

  toggle(): void {
    this.value = !this.value;
    try {
      this.store.setItem(HomeStyle.KEY, this.value ? 'classique' : 'garage');
    } catch {
      /* pour la session */
    }
    for (const listener of this.listeners) listener();
  }

  onChange(listener: () => void): void {
    this.listeners.push(listener);
  }
}
