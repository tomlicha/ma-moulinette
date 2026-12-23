import { createRunZonesScreen, type RunZonesScreen } from '../ui/devices/run-zones-view';
import { saveRunPace } from './rider';
import type { Wiring } from './wiring';

let screen: RunZonesScreen | undefined;

/** L'écran « Zones de course », chargé à sa première ouverture depuis la fiche du coureur (composition/rider.ts). */
export async function openRunZones(w: Wiring): Promise<void> {
  const heart = await w.heartRate();
  screen ??= createRunZonesScreen({
    save: (values, heartChanged) => {
      saveRunPace(w, values.thresholdPaceSPerKm);
      if (heartChanged) heart.zones.set('run', values.heart);
      w.log('zones de course enregistrées');
    },
    importHeart: (done) => heart.open(() => done(heart.zones.current()?.run)),
  });
  screen.open({ thresholdPaceSPerKm: w.settings.runPace(), heart: heart.zones.current()?.run });
}
