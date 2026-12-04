/** La progression à l'écran : calcul à partir du carnet, pastille, écran et récapitulatif. Chargé à part (composition/progress.ts). */
import { courseLoops } from '../domain/progress/course-loops';
import { levelAt } from '../domain/progress/level';
import { gainsBetween, overviewOf } from '../domain/progress/overview';
import { scoreRides } from '../domain/progress/score';
import { localDay } from '../domain/workout/plan-return';
import { RideLog } from '../infra/storage/ride-log';
import { LevelChip } from '../ui/progress/level-chip';
import { RIDES_SHOWN, setupProgressScreen } from '../ui/progress/progress-screen';
import { renderRecapProgress } from '../ui/progress/recap-progress';
import { byId as $ } from '../ui/shared/dom';
import type { Wiring } from './wiring';

export function createProgressKit(w: Wiring) {
  const rides = new RideLog(w.prefs);
  const network = w.journey.network;
  const loops = courseLoops(network);
  const courseName = (id: string) => network.courses.find((c) => c.id === id)?.name;
  const scored = () => scoreRides(rides.list(), loops);
  const riderBrief = () => `${w.readFtp()} W · ${w.riderInputs.massKg} kg`;

  const chip = new LevelChip($('home-rider-open'));
  const screen = setupProgressScreen({ openRider: () => w.riderProfile.open() });
  $<HTMLDialogElement>('rider-dialog').addEventListener('close', () => screen.setRiderBrief(riderBrief()));

  const content = (all = scored()) => ({ overview: overviewOf(all, localDay(Date.now()), Date.now(), RIDES_SHOWN), courseName, riderBrief: riderBrief() });

  /** Le carnet a changé (sortie écrite, reçue du compte) : la pastille et l'écran ouvert suivent. */
  function refresh(): void {
    const all = scored();
    chip.show(levelAt(all.at(-1)?.total ?? 0));
    if (screen.open) screen.show(content(all));
  }
  refresh();

  return {
    refresh,
    open: () => screen.show(content()),
    recap(fromMs: number, toMs: number): void {
      const gains = gainsBetween(scored(), fromMs, toMs);
      if (gains) w.recap.showProgress(fromMs, (host) => renderRecapProgress(host, gains, courseName));
    },
  };
}
