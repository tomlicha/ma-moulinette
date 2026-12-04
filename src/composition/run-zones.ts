import { createRunZonesScreen, type RunZonesScreen } from '../ui/devices/run-zones-view';
import type { Wiring } from './wiring';

let screen: RunZonesScreen | undefined;

/** L'écran « Zones de course », chargé à sa première ouverture depuis la fiche du coureur (composition/rider.ts). */
export async function openRunZones(w: Wiring): Promise<void> {
  const heart = await w.heartRate();
  screen ??= createRunZonesScreen({
    save: (values, heartChanged) => {
      w.settings.save('run-pace', values.thresholdPaceSPerKm);
      w.syncJournal.record('setting', 'run-pace', values.thresholdPaceSPerKm);
      // Séances de course (allures, durées estimées) et éditeur se redessinent, comme après un changement de FTP.
      w.ftpChanged();
      if (heartChanged) heart.zones.setRun(values.heart);
      w.log('zones de course enregistrées');
    },
    importHeart: (done) => heart.open(() => done(heart.zones.current()?.run)),
  });
  screen.open({ thresholdPaceSPerKm: w.settings.runPace(), heart: heart.zones.current()?.run });
}
