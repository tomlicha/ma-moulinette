import type { SavedWorkout } from '../domain/workout/library';
import type { Sport } from '../domain/workout/model';
import { defaultChoice, type KeptChoice } from '../domain/workout/today-choice';
import type { KeyValueStore } from '../shared/util/key-value-store';

export interface TodayChoiceDeps {
  store: KeyValueStore;
  sessions: () => readonly SavedWorkout[];
  resolves: (value: string) => boolean;
  today: () => string;
  current: () => string;
  /** Une sortie, une course, une séance, un groupe ou un départ en cours, ou l'écran Sortie ouvert. */
  busy: () => boolean;
  select: (value: string) => void;
}

type Kept = Partial<Record<Sport, KeptChoice>>;

/** La séance choisie quand on arrive : le choix fait à la main ce jour, sinon la séance du jour. Sur cet appareil. */
export class TodayChoice {
  static readonly KEY = 'mamoulinette.todayChoice';

  constructor(private readonly d: TodayChoiceDeps) {}

  apply(sport: Sport): void {
    if (this.d.busy()) return;
    const value = defaultChoice(this.d.sessions(), sport, this.d.today(), this.read()[sport], this.d.resolves);
    if (value !== this.d.current()) this.d.select(value);
  }

  keep(sport: Sport, value: string): void {
    this.write({ ...this.read(), [sport]: { day: this.d.today(), value } });
  }

  /** La séance est faite ou archivée : le choix de la rouler ne tient plus. */
  forget(value: string): void {
    const kept = this.read();
    for (const sport of ['ride', 'run'] as const) if (kept[sport]?.value === value) delete kept[sport];
    this.write(kept);
  }

  private read(): Kept {
    let raw: unknown;
    try {
      raw = JSON.parse(this.d.store.getItem(TodayChoice.KEY) ?? '{}');
    } catch {
      return {};
    }
    const out: Kept = {};
    for (const sport of ['ride', 'run'] as const) {
      const k = (raw as Partial<Record<Sport, Partial<KeptChoice>>> | null)?.[sport];
      if (typeof k?.day === 'string' && typeof k.value === 'string') out[sport] = { day: k.day, value: k.value };
    }
    return out;
  }

  private write(kept: Kept): void {
    try {
      this.d.store.setItem(TodayChoice.KEY, JSON.stringify(kept));
    } catch {
      // stockage plein : le choix ne tiendra que jusqu'au rechargement
    }
  }
}
