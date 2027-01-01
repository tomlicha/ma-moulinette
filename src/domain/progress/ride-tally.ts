import { tr } from '../../shared/i18n/tr';
import { normalizedPower, trainingLoad } from '../sim/power-metrics';
import { effortsOf, type EffortSample } from '../workout/efforts';
import type { Workout } from '../workout/model';
import { BEST_WINDOWS, isRideSegment, RIDE_ENTRY_VERSION, RIDE_LIMITS, type BestPower, type RideEntry, type RideSegment, type RideWorkout } from './ride-entry';

/** Une seconde de sortie, telle que le carnet la lit. */
export interface TallySecond {
  /** Seconde de l'horloge (epoch, en secondes) : une seule mesure par seconde. */
  t: number;
  powerW: number;
  cadenceRpm: number;
  speedKmh: number;
  /** Distance enregistrée (elle ne recule pas quand le trajet est déplacé) et altitude pédalée, en m. */
  distanceM: number;
  altitudeM: number;
  /** En séance de groupe ou en suivi. */
  together: boolean;
  /** Les comptes des autres membres du groupe à cette seconde (ceux qu'on connaît). */
  companions?: readonly string[];
  simulated: boolean;
  /** Routes parcourues de bout en bout depuis le départ, dans l'ordre. */
  roads: () => string[];
}

export interface RideStart {
  id: string;
  startMs: number;
  day: string;
  startMinute: number;
  courseId: string;
  ftpW: number;
  massKg: number;
}

/** Sous cette vitesse, sans pédaler, le cycliste est à l'arrêt : la seconde ne compte pas. */
const STILL_KMH = 3.6;
/** Au-delà, la distance a sauté (rattrapage d'un groupe, trajet rejoué) : rien n'a été roulé. */
const MAX_SPEED_MS = 40;
const SPIN_RPM = 100;

const round = (x: number, digits = 0) => Math.round(x * 10 ** digits) / 10 ** digits;

interface Track {
  workout: Workout;
  ftpW: number;
  plannedDay: string | undefined;
  completed: boolean;
  samples: EffortSample[];
}

/**
 * Le compte d'une sortie, seconde après seconde : distance, dénivelé, effort, meilleures puissances, routes, séances.
 * Pur : on lui donne les secondes, il rend l'entrée du carnet à la demande, en cours de route comme à la fin.
 */
export class RideTally {
  /** Puissances des secondes roulées, avec leur seconde : un trou coupe les meilleurs efforts. */
  private readonly power: { t: number; w: number }[] = [];
  private movingS = 0;
  private pedalingS = 0;
  private distanceM = 0;
  private climbM = 0;
  private joules = 0;
  private maxSpeedKmh = 0;
  private spin = 0;
  private spinS = 0;
  private togetherS = 0;
  private readonly companions = new Set<string>();
  private endMs: number;
  private simulated = false;
  private last: { t: number; distanceM: number; altitudeM: number } | undefined;
  private readonly roads: string[] = [];
  private roadsSeen = 0;
  /** Trajet déplacé depuis la dernière seconde comptée. */
  private moved = false;
  private readonly tracks: Track[] = [];
  private readonly segments: RideSegment[] = [];
  private current: Track | undefined;
  private target: { targetW: number | undefined; stepIndex: number } | undefined;

  constructor(private readonly start: RideStart) {
    this.endMs = start.startMs;
  }

  /** Secondes passées à pédaler : ce qui décide si la sortie mérite le carnet. */
  get pedaled(): number {
    return this.pedalingS;
  }

  /** Le trajet est déplacé (départ d'un groupe) : son saut d'altitude n'est pas une montée, ses routes sont nouvelles. */
  relocated(): void {
    this.moved = true;
    this.roadsSeen = 0;
  }

  add(s: TallySecond): void {
    const last = this.last;
    if (last && s.t <= last.t) return;
    const dt = last ? s.t - last.t : 1;
    const step = s.distanceM - (last?.distanceM ?? 0);
    const jumped = step < 0 || step > MAX_SPEED_MS * dt + 5;
    const climb = !jumped && !this.moved && last ? Math.max(0, s.altitudeM - last.altitudeM) : 0;
    this.moved = false;
    this.last = { t: s.t, distanceM: s.distanceM, altitudeM: s.altitudeM };
    const roads = s.roads();
    // Après un saut, les routes franchies d'un coup ne sont pas les siennes ; un trajet rejoué ne les recompte pas.
    if (!jumped) for (const r of roads.slice(this.roadsSeen)) if (this.roads.length < RIDE_LIMITS.roads) this.roads.push(r);
    this.roadsSeen = Math.max(this.roadsSeen, roads.length);

    // Un pic aberrant d'un capteur ne doit pas faire refuser toute la sortie.
    const powerW = Math.min(RIDE_LIMITS.powerW, Math.max(0, s.powerW));
    const pedaling = powerW > 0 || s.cadenceRpm > 0;
    // Une seconde sautée par une page ralentie ne coupe pas la série.
    this.spin = s.cadenceRpm > SPIN_RPM ? (dt <= 2 ? this.spin : 0) + 1 : 0;
    this.spinS = Math.max(this.spinS, this.spin);
    if (!pedaling && s.speedKmh <= STILL_KMH) return;

    this.endMs = (s.t + 1) * 1000;
    this.movingS++;
    if (pedaling) this.pedalingS++;
    if (!jumped) {
      this.distanceM += step;
      this.climbM += climb;
      this.maxSpeedKmh = Math.max(this.maxSpeedKmh, Math.min(300, s.speedKmh));
    }
    this.joules += powerW;
    this.power.push({ t: s.t, w: powerW });
    if (s.together) {
      this.togetherS++;
      for (const uid of s.companions ?? []) if (this.companions.size < RIDE_LIMITS.companions) this.companions.add(uid);
    }
    this.simulated ||= s.simulated;
    if (this.current && this.target) this.current.samples.push({ powerW, ...this.target });
  }

  /** Un segment vient d'être mené au bout. Un temps que le carnet refuserait est écarté : il ne doit pas perdre la sortie. */
  segmentDone(id: string, ms: number): void {
    const done = { id, ms: Math.round(ms) };
    if (this.segments.length < RIDE_LIMITS.segments && isRideSegment(done)) this.segments.push(done);
  }

  workoutStarted(workout: Workout, ftpW: number, plannedDay?: string): void {
    this.target = undefined;
    this.current = undefined;
    if (this.tracks.length >= RIDE_LIMITS.workouts) return;
    this.current = { workout, ftpW, plannedDay, completed: false, samples: [] };
    this.tracks.push(this.current);
  }

  /** Consigne et palier du moment, notés avec les secondes qui suivent. */
  workoutTarget(targetW: number | undefined, stepIndex: number): void {
    this.target = { targetW, stepIndex };
  }

  workoutEnded(completed: boolean): void {
    if (this.current) this.current.completed = completed;
    this.current = undefined;
    this.target = undefined;
  }

  entry(updatedAt: number): RideEntry {
    const watts = this.power.map((p) => p.w);
    const np = normalizedPower(watts);
    return {
      v: RIDE_ENTRY_VERSION,
      ...this.start,
      endMs: this.endMs,
      updatedAt,
      movingS: this.movingS,
      pedalingS: this.pedalingS,
      distanceM: round(this.distanceM),
      climbM: round(this.climbM, 1),
      workKj: round(this.joules / 1000, 1),
      ...(watts.length ? { avgPowerW: round(this.joules / watts.length) } : {}),
      ...(np !== undefined ? { normalizedW: round(np) } : {}),
      load: np !== undefined ? round(trainingLoad(watts.length, np, this.start.ftpW), 1) : 0,
      best: this.best(),
      maxSpeedKmh: round(this.maxSpeedKmh, 1),
      spinS: this.spinS,
      togetherS: this.togetherS,
      ...(this.companions.size ? { companions: [...this.companions].sort() } : {}),
      roads: [...this.roads],
      workouts: this.tracks.map((t) => this.summarize(t)),
      ...(this.segments.length ? { segments: [...this.segments] } : {}),
      simulated: this.simulated,
    };
  }

  private summarize(t: Track): RideWorkout {
    const efforts = effortsOf(t.workout, t.ftpW, t.samples);
    return {
      name: t.workout.name.slice(0, 200) || tr('Séance'),
      ...(t.plannedDay ? { plannedDay: t.plannedDay } : {}),
      completed: t.completed,
      ...(efforts ? { efforts } : {}),
    };
  }

  private best(): BestPower {
    const out: BestPower = {};
    for (const [key, size] of Object.entries(BEST_WINDOWS) as [keyof BestPower, number][]) {
      let sum = 0;
      let from = 0;
      let top: number | undefined;
      for (let i = 0; i < this.power.length; i++) {
        // Un arrêt coupe l'effort ; une seconde sautée, non.
        if (i > 0 && this.power[i]!.t - this.power[i - 1]!.t > 2) {
          sum = 0;
          from = i;
        }
        sum += this.power[i]!.w;
        if (i - from >= size) sum -= this.power[i - size]!.w;
        if (i - from >= size - 1) top = Math.max(top ?? 0, sum / size);
      }
      if (top !== undefined) out[key] = round(top);
    }
    return out;
  }
}
