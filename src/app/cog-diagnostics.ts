import type { SimulationParams } from '../infra/sensors/types';
import type { LogFn } from '../shared/util/log';
import type { GearState } from './virtual-gearbox';

/** Ce qui décide si un changement de vitesse peut se sentir, lu au moment où on en a besoin. */
export interface CogConditions {
  rideActive: boolean;
  trainerConnected: boolean;
  canSimulate: boolean;
  erg: boolean;
  /** Le trainer applique lui-même le braquet (protocole Zwift). */
  trainerGears: boolean;
}

export interface CogDiagnosticsDeps {
  gearing: () => GearState;
  conditions: () => CogConditions;
  log: LogFn;
  /** Envoie le journal sans attendre une erreur. */
  flush: (reason: string) => void;
  /** Rend de quoi annuler. */
  after: (ms: number, fn: () => void) => () => void;
  now: () => number;
}

/** La pente doit partir dès le pas suivant (100 ms) : au-delà, le changement n'a pas atteint le trainer. */
export const NO_GRADE_MS = 5_000;
/** Une manette qui répond mais n'envoie aucun appui. */
export const NO_PRESS_MS = 60_000;
/** Le temps d'essayer les boutons avant d'envoyer le journal de la manette. */
export const CLICK_REPORT_MS = 30_000;
/** Premier bilan d'une sortie, sans attendre son arrêt : l'onglet est souvent fermé avant. */
export const FIRST_REPORT_MS = 60_000;
/** Autant de coupures de la manette dans cette fenêtre : elle ne tient pas la liaison. */
export const DROPS = 3;
export const DROPS_WINDOW_MS = 5 * 60_000;
/** Changements dont on note la pente avant et après : de quoi juger s'ils se sentent. */
const LOGGED_EFFECTS = 10;

const pct = (x: number | undefined) => (x === undefined ? '?' : x.toFixed(1));

const freshRide = () => ({ shifts: 0, gears: undefined as [number, number] | undefined, sent: 0, grades: undefined as [number, number] | undefined });

const widen = (range: [number, number] | undefined, x: number): [number, number] => (range ? [Math.min(range[0], x), Math.max(range[1], x)] : [x, x]);

/**
 * Rend visibles dans les rapports les pannes du Zwift Cog, qui ne lèvent aucune erreur : un changement qui n'atteint pas
 * le trainer, une manette muette ou qui décroche, et un bilan de chaque sortie roulée avec les vitesses virtuelles.
 * Elle observe et journalise ; elle ne change rien à la sortie.
 */
export class CogDiagnostics {
  private ride = freshRide();
  private lastGrade: number | undefined;
  private shiftedFrom: { gear: number; grade: number | undefined } | undefined;
  private effects = 0;
  private presses = 0;
  private drops: number[] = [];
  private readonly told = new Set<string>();
  private cancelNoGrade: (() => void) | undefined;
  private cancelNoPress: (() => void) | undefined;
  private cancelReport: (() => void) | undefined;

  constructor(private readonly deps: CogDiagnosticsDeps) {}

  /** Joint à chaque rapport. */
  snapshot() {
    const g = this.deps.gearing();
    if (!g.enabled && !this.presses) return undefined;
    return {
      enabled: g.enabled,
      gear: g.gear,
      realRatio: Math.round(g.realRatio * 100) / 100,
      trainerGears: this.deps.conditions().trainerGears,
      shifts: this.ride.shifts,
      clickPresses: this.presses,
      clickDrops: this.drops.length,
    };
  }

  rideStarted(): void {
    this.ride = freshRide();
    this.effects = 0;
    this.told.clear();
    const g = this.deps.gearing();
    if (g.enabled) this.deps.log(`Cog : sortie avec vitesses virtuelles, vitesse ${g.gear}, braquet réel ${g.realRatio.toFixed(2)}, ${this.mode()}`);
  }

  rideStopped(): void {
    this.cancelTimers();
    if (this.deps.gearing().enabled) this.report();
  }

  /** Une vitesse a changé (bouton, clavier ou manette). */
  shifted(gear: number): void {
    const c = this.deps.conditions();
    if (!c.rideActive) return this.once('hors sortie', 'Cog : vitesse changée hors sortie, sans effet sur le trainer');
    if (c.erg) return this.once('erg', 'Cog : vitesse changée en ERG, sans effet');
    if (!c.canSimulate) return this.once('sim', 'Cog : changement sans effet, le trainer ne simule pas de pente', 'error');

    if (!this.ride.shifts) this.cancelReport = this.deps.after(FIRST_REPORT_MS, () => this.report());
    this.ride.shifts++;
    this.ride.gears = widen(this.ride.gears, gear);
    this.shiftedFrom = { gear, grade: this.lastGrade };
    this.cancelNoGrade?.();
    this.cancelNoGrade = this.deps.after(NO_GRADE_MS, () => {
      const now = this.deps.conditions();
      if (now.rideActive && now.canSimulate && !now.erg) {
        this.once('pente', `Cog : changement de vitesse sans pente envoyée au trainer en ${NO_GRADE_MS / 1000} s`, 'error');
      }
    });
  }

  /** Une pente est partie vers le trainer. */
  gradeSent(command: SimulationParams): void {
    this.cancelNoGrade?.();
    this.lastGrade = command.gradePct;
    if (!this.deps.gearing().enabled) return;
    this.ride.sent++;
    this.ride.grades = widen(this.ride.grades, command.gradePct);
    const from = this.shiftedFrom;
    this.shiftedFrom = undefined;
    if (!from || this.effects >= LOGGED_EFFECTS) return;
    this.effects++;
    const ratio = command.gearRatio === undefined ? '' : `, braquet ${command.gearRatio.toFixed(2)}`;
    this.deps.log(`Cog : vitesse ${from.gear}, pente ${pct(from.grade)} → ${pct(command.gradePct)} %${ratio}`);
  }

  /** La manette demande un cran. `enabled` : l'état des vitesses virtuelles à cet instant. */
  clickPressed(): void {
    this.presses++;
    this.cancelNoPress?.();
    if (!this.deps.gearing().enabled) this.once('coupées', 'Cog : appui sur la manette sans effet, vitesses virtuelles coupées', 'error');
  }

  clickConnected(): void {
    this.deps.after(CLICK_REPORT_MS, () => this.deps.flush('zwift-click'));
    if (this.presses) return;
    this.cancelNoPress?.();
    this.cancelNoPress = this.deps.after(NO_PRESS_MS, () =>
      this.deps.log(`Cog : manette connectée, aucun appui reçu en ${NO_PRESS_MS / 1000} s`, 'error'),
    );
  }

  clickLost(): void {
    this.cancelNoPress?.();
    const now = this.deps.now();
    this.drops = [...this.drops.filter((t) => now - t < DROPS_WINDOW_MS), now];
    if (this.drops.length >= DROPS) this.once('coupures', `Cog : manette coupée ${DROPS} fois en peu de temps (v2 verrouillée par Zwift ?)`, 'error');
  }

  clickDisconnected(): void {
    this.cancelNoPress?.();
  }

  /** Sélecteur fermé sans choisir : souvent parce que la manette n'y apparaît pas. Pas une erreur, mais à savoir. */
  clickNotChosen(): void {
    this.deps.log('Cog : sélecteur de manette fermé sans choix');
    this.deps.flush('click-not-chosen');
  }

  private report(): void {
    const { shifts, gears, sent, grades } = this.ride;
    const range = gears ? ` (vitesses ${gears[0]} à ${gears[1]})` : '';
    const slopes = grades ? ` de ${pct(grades[0])} à ${pct(grades[1])} %` : '';
    this.deps.log(`Cog : bilan, ${shifts} changement(s)${range}, ${sent} pente(s) envoyée(s)${slopes}, ${this.mode()}, ${this.presses} appui(s) de manette`);
    this.deps.flush('cog');
  }

  private mode(): string {
    return this.deps.conditions().trainerGears ? 'braquet géré par le trainer' : 'braquet simulé par la pente';
  }

  /** Une même panne n'est dite qu'une fois par sortie. */
  private once(key: string, message: string, level?: 'error'): void {
    if (this.told.has(key)) return;
    this.told.add(key);
    this.deps.log(message, level);
  }

  private cancelTimers(): void {
    this.cancelNoGrade?.();
    this.cancelReport?.();
  }
}
