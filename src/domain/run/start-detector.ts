import { STAND_SPEED_MS } from './stride';

/** Vitesse à partir de laquelle des pas peuvent être une course, en m/s (5,8 km/h : un petit footing). */
export const START_RUN_SPEED_MS = 1.6;
/** Cadence à partir de laquelle on court, en pas par minute : en marchant, même vite, on reste dessous. */
export const START_RUN_CADENCE_SPM = 140;
/** Course tenue ce temps d'affilée : c'est le départ. */
export const START_RUN_S = 5;
/** Marche tenue ce temps d'affilée, sans un arrêt : c'est une sortie en marchant, elle part aussi. */
export const START_WALK_S = 120;

export interface StartSigns {
  /** Vitesse mesurée par les capteurs, en m/s. */
  speedMs: number;
  /** Cadence mesurée, en pas par minute ; absente quand aucun capteur ne la donne (la vitesse juge alors seule). */
  cadenceSpm?: number;
  /** `false` : le capteur de foulée ne voit aucun pas, quoi que dise la bande. */
  steps?: boolean;
}

/**
 * La course a-t-elle commencé ? Marcher chez soi jusqu'au tapis n'est pas un départ : il faut courir quelques secondes,
 * ou marcher assez longtemps sans s'arrêter pour que ce soit voulu. Une fois partie, la réponse ne change plus.
 */
export class RunStartDetector {
  private runMs = 0;
  private walkMs = 0;
  private done = false;

  /** `dtS` secondes de plus avec les signes `signs` ; rend `true` dès que la course est partie. */
  update(dtS: number, { speedMs, cadenceSpm, steps }: StartSigns): boolean {
    // Un long trou entre deux pas (onglet endormi) ne prouve rien : il compte pour une seconde au plus.
    const dtMs = Math.round(Math.min(1, Math.max(0, dtS)) * 1000);
    const moving = speedMs >= STAND_SPEED_MS && steps !== false;
    const running = moving && speedMs >= START_RUN_SPEED_MS && (cadenceSpm === undefined || cadenceSpm >= START_RUN_CADENCE_SPM);
    this.runMs = running ? this.runMs + dtMs : 0;
    this.walkMs = moving ? this.walkMs + dtMs : 0;
    this.done ||= this.runMs >= START_RUN_S * 1000 || this.walkMs >= START_WALK_S * 1000;
    return this.done;
  }
}
