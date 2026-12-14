import { calibratedSpeed, NO_CALIBRATION } from '../../domain/run/calibration';
import type { RunInput } from '../../domain/run/run';
import { TypedEmitter } from '../../shared/util/typed-emitter';
import type { MeasurementSource } from './hub';
import type { Measurement } from './types';

/** Au-delà de ce délai sans nouvelle valeur, un champ n'est plus jugé frais (comme pour le trainer). */
export const RUN_FRESH_MS = 3000;

/** Un capteur de foulée entendu depuis moins longtemps que cela reste celui qui dit si le coureur a fait un pas. */
export const FOOTPOD_PRESENT_MS = 60_000;

export type RunSpeedSource = 'footpod' | 'treadmill';

/** Ce que les capteurs de course disent à un instant : de quoi faire avancer `Run`, et la puissance s'il y en a une. */
export interface RunReading extends RunInput {
  t: number;
  /** Qui a donné la vitesse ; absent quand aucune mesure n'est fraîche (la vitesse vaut alors 0). */
  speedSource?: RunSpeedSource;
  /**
   * Le coureur fait-il des pas, d'après le capteur de foulée ? Absent sans capteur de foulée : seule la bande parle,
   * et elle ne dit pas si quelqu'un court dessus.
   */
  steps?: boolean;
  /** Puissance de course mesurée (Stryd), en W. */
  powerW?: number;
}

type Field = 'speedKmh' | 'stepCadenceSpm' | 'inclinePct' | 'powerW';
type Latest = Partial<Record<Field, { v: number; t: number }>>;
const FIELDS: readonly Field[] = ['speedKmh', 'stepCadenceSpm', 'inclinePct', 'powerW'];

/**
 * Fusionne le tapis et le capteur de foulée en une seule lecture, celle que `Run` attend.
 *
 * - **Vitesse et cadence** : le capteur de foulée d'abord, il mesure le coureur ; la bande d'un tapis dérive
 *   souvent de quelques pour cent. Sa vitesse est corrigée par le facteur d'étalonnage. Sans lui, le tapis.
 * - **Inclinaison** : le tapis seul la connaît.
 * - **Puissance** : le capteur de foulée seul (Stryd).
 *
 * Chaque champ garde l'heure de sa dernière valeur : un capteur qui se tait cède la place à l'autre, et sans aucune
 * mesure fraîche la vitesse retombe à 0 (le coureur s'arrête dans le monde).
 */
export class RunSensors extends TypedEmitter<{ reading: [reading: RunReading] }> {
  private footpod: Latest = {};
  private treadmill: Latest = {};
  private footpodSource?: MeasurementSource;
  private treadmillSource?: MeasurementSource;
  private calibration = NO_CALIBRATION;

  /**
   * `profileFactor` : le coefficient de correction de la distance du coureur (étalonnage de fin de course, gardé dans
   * son profil), lu à chaque lecture : il vaut pour le tapis comme pour le capteur de foulée.
   */
  constructor(
    private readonly now: () => number = () => performance.now(),
    private readonly profileFactor: () => number = () => NO_CALIBRATION,
  ) {
    super();
  }

  attachTreadmill(src: MeasurementSource): void {
    this.treadmillSource = src;
    this.treadmill = {};
    src.on('measurement', (m) => {
      if (this.treadmillSource !== src) return;
      this.keep(this.treadmill, m);
    });
  }

  attachFootpod(src: MeasurementSource): void {
    this.footpodSource = src;
    this.footpod = {};
    src.on('measurement', (m) => {
      if (this.footpodSource !== src) return;
      this.keep(this.footpod, m);
    });
  }

  /** Oublie un appareil retiré : ses dernières valeurs ne comptent plus. */
  detach(role: RunSpeedSource): void {
    if (role === 'footpod') {
      this.footpodSource = undefined;
      this.footpod = {};
    } else {
      this.treadmillSource = undefined;
      this.treadmill = {};
    }
  }

  /** Facteur d'étalonnage du capteur de foulée (voir `domain/run/calibration.ts`). */
  setCalibration(factor: number): void {
    this.calibration = factor;
  }

  private keep(into: Latest, m: Measurement): void {
    for (const k of FIELDS) {
      const v = m[k];
      if (v !== undefined && Number.isFinite(v)) into[k] = { v, t: m.t };
    }
    this.emit('reading', this.reading(m.t));
  }

  /** La lecture à l'instant `t` (maintenant par défaut), avec les seuls champs frais. */
  reading(t = this.now()): RunReading {
    const fresh = (l: Latest, k: Field) => {
      const e = l[k];
      return e && t - e.t <= RUN_FRESH_MS ? e.v : undefined;
    };
    const podSpeed = fresh(this.footpod, 'speedKmh');
    const millSpeed = fresh(this.treadmill, 'speedKmh');
    const cadence = fresh(this.footpod, 'stepCadenceSpm') ?? fresh(this.treadmill, 'stepCadenceSpm');
    const incline = fresh(this.treadmill, 'inclinePct');
    const power = fresh(this.footpod, 'powerW');
    const r: RunReading = { t, speedMs: 0 };
    if (podSpeed !== undefined) {
      r.speedMs = calibratedSpeed(calibratedSpeed(podSpeed / 3.6, this.calibration), this.profileFactor());
      r.speedSource = 'footpod';
    } else if (millSpeed !== undefined) {
      r.speedMs = calibratedSpeed(millSpeed / 3.6, this.profileFactor());
      r.speedSource = 'treadmill';
    }
    if (cadence !== undefined) r.cadenceSpm = cadence;
    if (incline !== undefined) r.inclinePct = incline;
    if (power !== undefined) r.powerW = power;
    const heard = this.footpod.speedKmh;
    if (heard && t - heard.t <= FOOTPOD_PRESENT_MS) r.steps = (podSpeed ?? 0) > 0 && (fresh(this.footpod, 'stepCadenceSpm') ?? 0) > 0;
    return r;
  }
}
