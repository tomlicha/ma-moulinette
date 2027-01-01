import { tr } from '../shared/i18n/tr';
import { boundedFactor, calibrationFactor, MIN_CALIBRATION_DISTANCE_M } from '../domain/run/calibration';
import type { Recording } from '../infra/export/recorder';
import type { SyncJournal } from '../infra/sync/journal';
import type { SettingsStore } from './settings-store';

/**
 * La course que l'étalonnage corrige : celle que l'export prendrait maintenant. Ses échantillons sont ceux de
 * l'enregistrement (la sortie figée les partage) : les corriger corrige aussi ce qui sera exporté.
 */
export interface CalibratedRecording {
  current(): Recording | undefined;
}

export type CalibrationOutcome =
  | { ok: true; /** Nouveau coefficient du profil. */ factor: number; /** Correction appliquée à la course. */ ratio: number }
  | { ok: false; message: string };

export interface RunCalibratorDeps {
  settings: Pick<SettingsStore, 'runCalibration' | 'save'>;
  journal: Pick<SyncJournal, 'record'>;
  recording: CalibratedRecording;
  log: (line: string) => void;
}

/** La distance que la course enregistrée a comptée, en mètres. */
export function recordedDistanceM(rec: Recording): number {
  const d = rec.samples.map((s) => s.distanceM).filter((x): x is number => x !== undefined);
  return d.length ? Math.max(...d) - Math.min(...d) : 0;
}

/**
 * L'étalonnage de fin de course : le coureur dit la distance réellement courue (piste, tour de lac, affichage du tapis),
 * la course s'ajuste et le coefficient de correction va dans son profil, que la prochaine course reprend d'elle-même (et
 * ses autres appareils, par la synchronisation). Une seule responsabilité : en tirer le coefficient et le garder.
 */
export class RunCalibrator {
  constructor(private readonly d: RunCalibratorDeps) {}

  apply(actualKm: number): CalibrationOutcome {
    const rec = this.d.recording.current();
    const measuredM = rec ? recordedDistanceM(rec) : 0;
    if (!rec || !(measuredM >= MIN_CALIBRATION_DISTANCE_M)) return { ok: false, message: tr('Il faut au moins {MIN_CALIBRATION_DISTANCE_M} m courus pour étalonner.', { MIN_CALIBRATION_DISTANCE_M }) };
    const ratio = calibrationFactor(actualKm * 1000, measuredM);
    if (ratio === undefined) {
      return { ok: false, message: actualKm * 1000 < MIN_CALIBRATION_DISTANCE_M ? tr('La distance réelle doit faire au moins {MIN_CALIBRATION_DISTANCE_M} m.', { MIN_CALIBRATION_DISTANCE_M }) : tr('L’écart dépasse 20 % : vérifie la distance saisie.') };
    }
    // La distance enregistrée porte déjà le coefficient du profil : le nouveau est le produit des deux.
    const factor = boundedFactor(this.d.settings.runCalibration() * ratio);
    if (factor === undefined) return { ok: false, message: tr('Le coefficient cumulé dépasse 20 % : vérifie la distance saisie.') };
    for (const s of rec.samples) {
      if (s.distanceM !== undefined) s.distanceM *= ratio;
      if (s.speedMs !== undefined) s.speedMs *= ratio;
    }
    this.d.settings.save('run-calibration', factor);
    this.d.journal.record('setting', 'run-calibration', factor);
    this.d.log(`étalonnage de la course : ${(measuredM / 1000).toFixed(3)} km comptés, ${actualKm} km réels, coefficient ${factor}`);
    return { ok: true, factor, ratio };
  }
}
