/** Un échantillon par seconde ; un champ absent signifie « pas de donnée fiable à cet instant ». */
export interface Sample {
  /** Instant en ms epoch, arrondi à la seconde. */
  t: number;
  powerW?: number;
  cadenceRpm?: number;
  heartRateBpm?: number;
  /** Course à pied : pas par minute (deux par foulée). */
  cadenceSpm?: number;
  /** Course à pied : énergie dépensée depuis le départ, en kcal (modèle du coureur). */
  energyKcal?: number;
  speedMs?: number;
  distanceM?: number;
  altitudeM?: number;
  /** Position sur la Terre (domain/course/geo.ts) ; absente sans sortie ni course à l'écran. */
  latitudeDeg?: number;
  longitudeDeg?: number;
  /** Séance : consigne du moment, en W. Sert au récapitulatif ; non encodée dans le FIT. */
  targetW?: number;
  /** Séance : rang du palier en cours dans la séance. Sert au récapitulatif et découpe le FIT en tours. */
  stepIndex?: number;
  /** Premier échantillon après un trajet déplacé : l'écart d'altitude avec le précédent n'est pas du dénivelé. Non encodé dans le FIT. */
  relocated?: boolean;
}

export type SampleValues = Partial<Omit<Sample, 't' | 'relocated'>>;

export interface Pause {
  fromMs: number;
  toMs: number;
}

/** Le sport enregistré : vélo (par défaut) ou course à pied. */
export type RecordedSport = 'bike' | 'run';

/** Sortie terminée, prête à être encodée. `elapsedS` inclut les pauses, `timerS` non. */
export interface Recording {
  /** Absent : vélo. */
  sport?: RecordedSport;
  startMs: number;
  endMs: number;
  elapsedS: number;
  timerS: number;
  samples: Sample[];
  pauses: Pause[];
}

export type RecorderState = 'idle' | 'recording' | 'paused';

/** Au-delà de ce délai sans nouvelle valeur, un champ est jugé périmé et omis de l'échantillon. */
const STALE_MS = 3000;

const FIELDS = ['powerW', 'cadenceRpm', 'heartRateBpm', 'cadenceSpm', 'energyKcal', 'speedMs', 'distanceM', 'altitudeM', 'latitudeDeg', 'longitudeDeg', 'targetW', 'stepIndex'] as const;

/** Le sportif bouge : une puissance, un coup de pédale ou un pas. */
const moving = (s: Sample) => (s.powerW ?? 0) > 0 || (s.cadenceRpm ?? 0) > 0 || (s.cadenceSpm ?? 0) > 0;

/**
 * Enregistre la sortie à 1 Hz. Pur : l'appelant fournit l'horloge, les valeurs et le rythme des `tick`.
 * L'enregistrement démarre au premier tick qui voit une puissance ou une cadence fraîche non nulle (premier coup de pédale,
 * premier pas).
 */
export class RideRecorder {
  /** Le sport de l'enregistrement en cours, noté dans la sortie terminée. */
  sport: RecordedSport = 'bike';
  private latest: { [K in (typeof FIELDS)[number]]?: { v: number; at: number } } = {};
  private samples: Sample[] = [];
  private pauses: Pause[] = [];
  private pausedAt?: number;
  /** Trajet déplacé, pas encore noté : la marque attend un échantillon qui porte la nouvelle altitude. */
  private relocationPending = false;

  constructor(private readonly staleMs = STALE_MS) {}

  get state(): RecorderState {
    if (this.pausedAt !== undefined) return 'paused';
    return this.samples.length ? 'recording' : 'idle';
  }

  get sampleCount(): number {
    return this.samples.length;
  }

  update(values: SampleValues, nowMs: number) {
    for (const k of FIELDS) {
      const v = values[k];
      if (v !== undefined && Number.isFinite(v)) this.latest[k] = { v, at: nowMs };
    }
  }

  /** Le trajet vient d'être déplacé : l'ancienne place ne vaut plus, le premier échantillon à porter la nouvelle altitude est marqué. */
  relocated() {
    delete this.latest.altitudeM;
    delete this.latest.latitudeDeg;
    delete this.latest.longitudeDeg;
    this.relocationPending = true;
  }

  /** Le sportif bouge-t-il en ce moment ? D'après les dernières valeurs fraîches, enregistrement en pause compris. */
  pedaling(nowMs: number): boolean {
    return (['powerW', 'cadenceRpm', 'cadenceSpm'] as const).some((k) => {
      const entry = this.latest[k];
      return !!entry && nowMs - entry.at <= this.staleMs && entry.v > 0;
    });
  }

  /** Ajoute un échantillon si l'enregistrement est actif et qu'une seconde nouvelle est écoulée. */
  tick(nowMs: number): Sample | undefined {
    if (this.pausedAt !== undefined) return undefined;
    const t = Math.round(nowMs / 1000) * 1000;
    const last = this.samples.at(-1);
    if (last && t <= last.t) return undefined;

    const sample: Sample = { t };
    let fresh = false;
    for (const k of FIELDS) {
      const entry = this.latest[k];
      if (entry && nowMs - entry.at <= this.staleMs) {
        sample[k] = entry.v;
        fresh = true;
      }
    }
    // Rien à enregistrer avant le premier coup de pédale (même déclencheur que la séance, app/auto-start.ts) :
    // rejoindre la sortie ou recevoir une mesure à 0 W ne lance pas l'enregistrement.
    if (!last && !(fresh && moving(sample))) return undefined;
    if (this.relocationPending && sample.altitudeM !== undefined) {
      sample.relocated = true;
      this.relocationPending = false;
    }
    this.samples.push(sample);
    return sample;
  }

  pause(nowMs: number) {
    if (this.state === 'recording') this.pausedAt = nowMs;
  }

  resume(nowMs: number) {
    if (this.pausedAt === undefined) return;
    this.pauses.push({ fromMs: this.pausedAt, toMs: nowMs });
    this.pausedAt = undefined;
  }

  /** Termine l'enregistrement et le remet à zéro ; `undefined` si aucun échantillon n'a été pris. */
  finish(nowMs: number): Recording | undefined {
    const recording = this.snapshot(nowMs);
    this.reset();
    return recording;
  }

  /** Sortie enregistrée jusqu'ici, sans arrêter l'enregistrement ; `undefined` si aucun échantillon n'a été pris. */
  snapshot(nowMs: number, { trimIdle = false } = {}): Recording | undefined {
    // `trimIdle` : la sortie s'arrête au dernier mouvement, l'attente à l'arrêt qui le suit est écartée.
    const samples = trimIdle ? this.samples.slice(0, this.samples.reduce((end, s, i) => (moving(s) ? i + 1 : end), 0)) : this.samples.slice();
    const first = samples[0];
    const last = samples.at(-1);
    if (!first || !last) return undefined;
    const startMs = first.t;
    const endMs = last.t + 1000; // chaque échantillon couvre la seconde qu'il ouvre
    const open = this.pausedAt !== undefined ? [{ fromMs: this.pausedAt, toMs: nowMs }] : []; // pause en cours, refermée
    const pauses = [...this.pauses, ...open]
      .map((p) => ({ fromMs: Math.max(p.fromMs, startMs), toMs: Math.min(p.toMs, endMs) }))
      .filter((p) => p.toMs > p.fromMs);
    const pausedMs = pauses.reduce((sum, p) => sum + (p.toMs - p.fromMs), 0);
    return {
      ...(this.sport === 'run' ? { sport: 'run' as const } : {}),
      startMs,
      endMs,
      elapsedS: (endMs - startMs) / 1000,
      timerS: Math.max(0, (endMs - startMs - pausedMs) / 1000),
      samples,
      pauses,
    };
  }

  /**
   * Le cycliste est-il reparti après `tMs` ? Il faut un arrêt (une seconde sans puissance ni cadence), puis `seconds`
   * secondes pédalées d'affilée. Le pédalage qui continue sans arrêt après `tMs` (on mouline en fin de séance) ne compte pas.
   */
  resumedAfter(tMs: number, seconds: number): boolean {
    let stopped = false;
    let run = 0;
    for (const s of this.samples) {
      if (s.t < tMs) continue;
      if (moving(s)) {
        if (stopped && ++run >= seconds) return true;
      } else {
        stopped = true;
        run = 0;
      }
    }
    return false;
  }

  reset() {
    this.samples = [];
    this.pauses = [];
    this.pausedAt = undefined;
    this.latest = {};
    this.relocationPending = false;
  }
}
