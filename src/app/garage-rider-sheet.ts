import { DEFAULT_HR_CEILINGS, typedHrScale, type HrScale } from '../domain/hr/hr-zones';
import { parsePace } from '../domain/run/pace';
import { clampValue, FTP_LIMITS, MASS_LIMITS, THRESHOLD_PACE_LIMITS } from '../domain/sim/rider-limits';

/** Pas de l'allure au seuil, en secondes par kilomètre. */
const PACE_STEP_S = 5;

export type RiderSport = 'bike' | 'run';

/** Ce que la fiche montre. */
export interface RiderSheetState {
  sport: RiderSport;
  ftpW: number;
  massKg: number;
  massLocked: boolean;
  paceSPerKm: number;
  /** Les plafonds cardio du sport montré, tels qu'ils sont dans les champs. */
  heart: readonly string[];
  /** La saisie cardio ne fait pas une échelle : rien n'est enregistré. */
  heartInvalid: boolean;
}

export interface RiderSheetDeps {
  values: {
    sport(): RiderSport;
    chooseSport(s: RiderSport): void;
    ftpW(): number;
    massKg(): number;
    massLocked(): boolean;
    setFtp(v: number): void;
    setMass(v: number): void;
    paceSPerKm(): number;
    setPace(v: number): void;
  };
  heart: {
    current(sport: RiderSport): HrScale | undefined;
    load(): Promise<void>;
    set(sport: RiderSport, scale: HrScale | undefined): void;
    import(done: () => void): void;
  };
  stage: { pose(): void; unpose(): void };
  view: { setFocus(f: 'room' | 'sheet'): void; setSpin(deg: number): void };
  panel: { show(s: RiderSheetState): void; hide(): void };
}

/**
 * La fiche du coureur au garage (docs/superpowers/specs/2026-12-23-fiche-au-garage-design.md) : la caméra vient à lui là où
 * il est, le panneau montre masse, FTP et zones à vélo, allure au seuil en course, et le cardio du sport. Chaque changement
 * s'enregistre aussitôt ; les zones cardiaques seulement quand la saisie fait une échelle.
 */
export class GarageRiderSheet {
  private open_ = false;
  private spun = 0;
  private readonly fields: Record<RiderSport, string[]> = { bike: [], run: [] };
  private readonly invalid: Record<RiderSport, boolean> = { bike: false, run: false };

  constructor(private readonly deps: RiderSheetDeps) {}

  get isOpen(): boolean {
    return this.open_;
  }

  open(): void {
    if (this.open_) return this.show();
    this.open_ = true;
    this.invalid.bike = this.invalid.run = false;
    this.seedHeart();
    this.deps.stage.pose();
    this.show();
    // Le panneau posé d'abord : la caméra cadre la part qu'il laisse libre.
    this.deps.view.setFocus('sheet');
    this.loadHeart();
  }

  close(): void {
    if (!this.open_) return;
    this.open_ = false; // d'abord : le panneau qui se cache peut rappeler close()
    this.deps.stage.unpose();
    this.deps.view.setFocus('room');
    this.spun = 0;
    this.deps.view.setSpin(0);
    this.deps.panel.hide();
  }

  /** Une valeur a pu changer ailleurs (compte synchronisé, import, sport du garage) : la fiche suit. */
  refresh(): void {
    if (!this.open_) return;
    this.seedHeart();
    this.show();
  }

  spin(deltaDeg: number): void {
    if (!this.open_) return;
    this.spun += deltaDeg;
    this.deps.view.setSpin(this.spun);
  }

  sport(s: RiderSport): void {
    if (!this.open_) return;
    this.deps.values.chooseSport(s);
    this.show();
  }

  mass(v: number): void {
    const { values } = this.deps;
    if (!this.open_) return;
    if (!values.massLocked()) {
      const next = clampValue(v, MASS_LIMITS.min, MASS_LIMITS.max, values.massKg());
      if (next !== values.massKg()) values.setMass(next);
    }
    this.show(); // même refusée, la saisie reprend la valeur gardée
  }

  stepMass(direction: -1 | 1): void {
    this.mass(this.deps.values.massKg() + direction);
  }

  ftp(v: number): void {
    const { values } = this.deps;
    if (!this.open_) return;
    const next = clampValue(v, FTP_LIMITS.min, FTP_LIMITS.max, values.ftpW());
    if (next !== values.ftpW()) values.setFtp(next);
    this.show();
  }

  stepFtp(direction: -1 | 1): void {
    this.ftp(this.deps.values.ftpW() + direction);
  }

  pace(text: string): void {
    this.setPace(parsePace(text) ?? this.deps.values.paceSPerKm());
  }

  /** `1` : un seuil plus lent ; `-1` : plus rapide. */
  stepPace(direction: -1 | 1): void {
    this.setPace(this.deps.values.paceSPerKm() + direction * PACE_STEP_S);
  }

  heartCeiling(index: number, text: string): void {
    const sport = this.deps.values.sport();
    const fields = this.fields[sport];
    if (!this.open_ || index < 0 || index >= fields.length) return;
    fields[index] = text;
    const scale = typedHrScale(fields);
    this.invalid[sport] = scale === null;
    // Sans changement, rien n'est écrit : la provenance des zones reste la leur.
    if (scale !== null && scale?.join() !== this.deps.heart.current(sport)?.join()) this.deps.heart.set(sport, scale);
    this.show();
  }

  importHeart(): void {
    this.deps.heart.import(() => {
      this.invalid.bike = this.invalid.run = false;
      this.refresh();
    });
  }

  private setPace(value: number): void {
    const { values } = this.deps;
    if (!this.open_) return;
    const next = clampValue(value, THRESHOLD_PACE_LIMITS.min, THRESHOLD_PACE_LIMITS.max, values.paceSPerKm());
    if (next !== values.paceSPerKm()) values.setPace(next);
    this.show();
  }

  /** Les champs reprennent les zones gardées, sauf un sport dont la saisie refusée est encore en cours. */
  private seedHeart(): void {
    for (const sport of ['bike', 'run'] as const) {
      if (this.invalid[sport]) continue;
      const scale = this.deps.heart.current(sport);
      this.fields[sport] = scale ? scale.map(String) : Array<string>(DEFAULT_HR_CEILINGS).fill('');
    }
  }

  /** Les zones cardiaques sont chargées à part : la fiche les montre dès qu'elles arrivent. */
  private loadHeart(): void {
    void this.deps.heart.load().then(
      () => this.refresh(),
      () => undefined, // indisponibles : les champs restent ceux qu'on a
    );
  }

  private show(): void {
    if (!this.open_) return;
    const { values } = this.deps;
    const sport = values.sport();
    this.deps.panel.show({
      sport,
      ftpW: values.ftpW(),
      massKg: values.massKg(),
      massLocked: values.massLocked(),
      paceSPerKm: values.paceSPerKm(),
      heart: [...this.fields[sport]],
      heartInvalid: this.invalid[sport],
    });
  }
}
