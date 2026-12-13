import type { GarageItem } from '../domain/garage/layout';

type DeviceState = 'disconnected' | 'connecting' | 'connected' | 'error';
type Sport = 'bike' | 'run';

/** L'appareil qui dit à lui seul le sport : la ceinture cardio sert aux deux. */
const SPORT_OF: Partial<Record<GarageItem, Sport>> = { trainer: 'bike', treadmill: 'run', footpod: 'run' };

export interface SportFollowerDeps {
  states(): Readonly<Record<GarageItem, DeviceState>>;
  /** Une sortie, une course ou un départ est en cours : le sport ne bouge plus. */
  busy(): boolean;
  choose(sport: Sport): void;
}

/**
 * Le sport suit le matériel : un home trainer qui se connecte met le garage à vélo, un tapis ou un capteur de foulée le
 * met en course à pied. Seule une connexion nouvelle compte : ensuite, le choix du coureur reste.
 */
export class SportFollower {
  private readonly connected = new Set<GarageItem>();

  constructor(private readonly deps: SportFollowerDeps) {}

  /** À chaque changement d'état des appareils. */
  update(): void {
    const states = this.deps.states();
    let sport: Sport | undefined;
    for (const item of Object.keys(SPORT_OF) as GarageItem[]) {
      if (states[item] !== 'connected') this.connected.delete(item);
      else if (!this.connected.has(item)) {
        this.connected.add(item);
        sport = SPORT_OF[item];
      }
    }
    if (sport && !this.deps.busy()) this.deps.choose(sport);
  }
}
