import { boundedFactor, NO_CALIBRATION } from '../domain/run/calibration';
import type { KeyValueStore } from '../shared/util/key-value-store';

const KEY = 'mamoulinette.footpodCalibration';

/**
 * Le facteur d'étalonnage de chaque capteur de foulée, gardé sur l'appareil sous le nom du capteur : deux capteurs
 * (ou deux paires de chaussures qui ont chacune le leur) ne mesurent pas pareil. Un stockage bloqué n'est pas une
 * erreur : le facteur vaut alors pour la session.
 */
export class FootpodCalibration {
  private factors: Record<string, number> = {};

  constructor(private readonly store: KeyValueStore) {
    try {
      const raw: unknown = JSON.parse(store.getItem(KEY) ?? '{}');
      for (const [name, f] of Object.entries(raw ?? {})) if (typeof f === 'number' && boundedFactor(f) !== undefined) this.factors[name] = f;
    } catch {
      // stockage bloqué ou contenu illisible : pas de correction
    }
  }

  of(name: string | undefined): number {
    return (name !== undefined ? this.factors[name] : undefined) ?? NO_CALIBRATION;
  }

  /** Garde le facteur du capteur `name` ; sans correction (1), il est oublié. */
  set(name: string, factor: number): void {
    const f = boundedFactor(factor);
    if (f === undefined) return;
    if (f === NO_CALIBRATION) delete this.factors[name];
    else this.factors[name] = f;
    try {
      this.store.setItem(KEY, JSON.stringify(this.factors));
    } catch {
      // stockage bloqué : le facteur vaut pour la session
    }
  }
}
