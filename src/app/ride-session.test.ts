import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COL_DES_ERABLES } from '../domain/course/courses/col-des-erables';
import { Journey } from '../domain/sim/journey';
import { DEFAULT_RIDER } from '../domain/sim/physics';
import { GradeController } from './grade-controller';
import { RideSession, type NearbyRider, type RideFrame, type RideTrainer } from './ride-session';
import { SensorReadings } from './sensor-readings';

function setup(over: { riders?: () => NearbyRider[]; canSimulate?: boolean; assist?: () => number; flat?: () => boolean; boost?: () => number; solo?: () => boolean } = {}) {
  const journey = new Journey(COL_DES_ERABLES);
  const readings = new SensorReadings();
  const grade = new GradeController();
  const trainer = {
    canSimulate: over.canSimulate ?? true,
    capabilities: { targetPower: true, simulation: true },
    setErgActive: vi.fn(),
    sendCourseGrade: vi.fn(),
    resetToFlat: vi.fn(),
  } satisfies RideTrainer;
  const session = new RideSession({
    journey,
    readings,
    grade,
    trainer,
    gearing: () => ({ enabled: false, gear: 12, virtualRatio: 2.4, realRatio: 2.43 }),
    ftp: () => 200,
    riders: over.riders ?? (() => []),
    ...(over.assist ? { assist: over.assist } : {}),
    ...(over.flat ? { flat: over.flat } : {}),
    ...(over.boost ? { boost: over.boost } : {}),
    ...(over.solo ? { solo: over.solo } : {}),
  });
  return { session, journey, readings, grade, trainer };
}

const COURSE = COL_DES_ERABLES.courses[0]!.id;

describe('RideSession', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('est inactive tant qu\'on n\'a pas démarré', () => {
    const { session } = setup();
    expect(session.active).toBe(false);
    expect(session.snapshot).toBeUndefined();
    expect(session.rider).toBeUndefined();
    expect(session.climbM).toBe(0);
  });

  it('démarre : annonce la masse, garde le cycliste et un premier état', () => {
    const { session } = setup();
    const started = vi.fn();
    session.on('started', started);
    session.start(72, COURSE);
    expect(started).toHaveBeenCalledWith(72);
    expect(session.active).toBe(true);
    expect(session.rider?.massKg).toBe(72);
    expect(session.snapshot?.distanceM).toBe(0);
  });

  it('repart du départ du parcours choisi', () => {
    const { session, journey } = setup();
    const other = COL_DES_ERABLES.courses[1]!;
    session.start(80, other.id);
    expect(journey.name).toBe(other.name);
  });

  it('ignore un second départ pendant une sortie', () => {
    const { session } = setup();
    const started = vi.fn();
    session.on('started', started);
    session.start(80, COURSE);
    session.start(60, COURSE);
    expect(started).toHaveBeenCalledTimes(1);
    expect(session.rider?.massKg).toBe(80);
  });

  it('avance toutes les 100 ms avec la puissance mesurée', () => {
    const { session, readings } = setup();
    const frames: RideFrame[] = [];
    session.on('tick', (f) => frames.push(f));
    readings.record({ powerW: 250, cadenceRpm: 90 });
    session.start(80, COURSE);
    vi.advanceTimersByTime(1000);
    readings.record({ powerW: 250, cadenceRpm: 90 });
    vi.advanceTimersByTime(100);
    expect(frames.length).toBeGreaterThanOrEqual(10);
    expect(frames[0]!.powerW).toBe(250);
    expect(frames[0]!.cadenceRpm).toBe(90);
    expect(session.snapshot!.distanceM).toBeGreaterThan(0);
    expect(session.snapshot!.speedKmh).toBeGreaterThan(0);
  });

  it('sans pédaler, le cycliste reste immobile', () => {
    const { session } = setup();
    session.start(80, COURSE);
    vi.advanceTimersByTime(2000);
    expect(session.snapshot!.distanceM).toBe(0);
  });

  it('envoie la pente du parcours au trainer dès le premier pas', () => {
    const { session, trainer } = setup();
    session.start(80, COURSE);
    vi.advanceTimersByTime(100);
    expect(trainer.sendCourseGrade).toHaveBeenCalledTimes(1);
    expect(trainer.sendCourseGrade.mock.calls[0]![0]).toMatchObject({ massKg: 80 });
  });

  it('palier en roue libre : roule à plat, la pente du parcours n\'est ni publiée ni envoyée au trainer', () => {
    let flat = false;
    const { session, readings, trainer } = setup({ flat: () => flat });
    readings.record({ powerW: 250, cadenceRpm: 90 });
    session.start(80, COURSE);
    // Roule assez longtemps pour atteindre une pente non nulle du parcours.
    let onSlope = false;
    for (let i = 0; i < 600 && !onSlope; i++) {
      readings.record({ powerW: 250, cadenceRpm: 90 });
      vi.advanceTimersByTime(1000);
      onSlope = Math.abs(session.snapshot!.gradePct) > 0.5;
    }
    expect(onSlope).toBe(true);
    flat = true;
    trainer.sendCourseGrade.mockClear();
    readings.record({ powerW: 250, cadenceRpm: 90 });
    vi.advanceTimersByTime(5000);
    expect(session.snapshot!.gradePct).toBe(0);
    const sent = trainer.sendCourseGrade.mock.calls.map((c) => c[0].gradePct as number);
    expect(sent.at(-1)).toBe(0);
    flat = false;
    readings.record({ powerW: 250, cadenceRpm: 90 });
    vi.advanceTimersByTime(1000);
    expect(session.snapshot!.gradePct).not.toBe(0);
  });

  it('n\'envoie rien à un trainer qui ne simule pas', () => {
    const { session, trainer } = setup({ canSimulate: false });
    session.start(80, COURSE);
    vi.advanceTimersByTime(500);
    expect(trainer.sendCourseGrade).not.toHaveBeenCalled();
  });

  describe('pause et reprise', () => {
    it('la pause arrête les pas sans finir la sortie, et dit où le cycliste s\'arrête', () => {
      const { session, readings } = setup();
      const paused = vi.fn();
      const ticks = vi.fn();
      session.on('paused', paused);
      readings.record({ powerW: 250 });
      session.start(80, COURSE);
      vi.advanceTimersByTime(500);
      session.on('tick', ticks);
      session.pause();
      expect(paused).toHaveBeenCalledWith(session.snapshot!.distanceM);
      expect(session.paused).toBe(true);
      expect(session.active).toBe(true);
      vi.advanceTimersByTime(1000);
      expect(ticks).not.toHaveBeenCalled();
      session.pause(); // sans effet
      expect(paused).toHaveBeenCalledTimes(1);
    });

    it('la reprise relance les pas et renvoie la pente', () => {
      const { session, trainer } = setup();
      const resumed = vi.fn();
      const ticks = vi.fn();
      session.on('resumed', resumed);
      session.start(80, COURSE);
      vi.advanceTimersByTime(100);
      session.pause();
      trainer.sendCourseGrade.mockClear();
      session.resume();
      session.on('tick', ticks);
      vi.advanceTimersByTime(100);
      expect(resumed).toHaveBeenCalledTimes(1);
      expect(session.paused).toBe(false);
      expect(ticks).toHaveBeenCalled();
      expect(trainer.sendCourseGrade).toHaveBeenCalledTimes(1); // le trainer reconnecté repart de zéro
    });

    it('pause et reprise sans sortie, ou sans pause, ne font rien', () => {
      const { session } = setup();
      const spy = vi.fn();
      session.on('paused', spy);
      session.on('resumed', spy);
      session.pause();
      session.resume();
      session.start(80, COURSE);
      session.resume();
      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe('arrêt', () => {
    it('termine la sortie : relâche l\'ERG, annonce la distance et remet le trainer à plat', () => {
      const { session, readings, trainer } = setup();
      let activeDuringEvent: boolean | undefined;
      const stopped = vi.fn(() => (activeDuringEvent = session.active));
      session.on('stopped', stopped);
      readings.record({ powerW: 250 });
      session.start(80, COURSE);
      vi.advanceTimersByTime(500);
      const at = session.snapshot!.distanceM;
      session.stop();
      expect(stopped).toHaveBeenCalledWith(at);
      expect(activeDuringEvent).toBe(false); // déjà terminée pendant l'événement
      expect(session.active).toBe(false);
      expect(trainer.setErgActive).toHaveBeenCalledWith(false);
      expect(trainer.resetToFlat).toHaveBeenCalledTimes(1);
    });

    it('ne remet pas le trainer à plat si on repart aussitôt', () => {
      const { session, trainer } = setup();
      session.start(80, COURSE);
      session.stop(false);
      expect(trainer.resetToFlat).not.toHaveBeenCalled();
    });

    it('plus aucun pas après l\'arrêt', () => {
      const { session } = setup();
      const ticks = vi.fn();
      session.start(80, COURSE);
      session.stop();
      session.on('tick', ticks);
      vi.advanceTimersByTime(1000);
      expect(ticks).not.toHaveBeenCalled();
    });

    it('arrêter sans sortie ne fait rien', () => {
      const { session, trainer } = setup();
      const stopped = vi.fn();
      session.on('stopped', stopped);
      session.stop();
      expect(stopped).not.toHaveBeenCalled();
      expect(trainer.setErgActive).not.toHaveBeenCalled();
    });

    it('arrêtée en pause, la sortie s\'arrête bien aussi', () => {
      const { session } = setup();
      session.start(80, COURSE);
      session.pause();
      session.stop();
      expect(session.active).toBe(false);
      expect(session.paused).toBe(false);
    });
  });

  describe('aspiration', () => {
    it('est nulle seul sur la route', () => {
      const { session, readings } = setup();
      readings.record({ powerW: 250 });
      session.start(80, COURSE);
      vi.advanceTimersByTime(300);
      expect(session.draft).toBe(0);
    });

    it('profite d\'un coureur juste devant, sur la même route et dans le même sens', () => {
      const { session, readings, journey } = setup({
        riders: () => {
          const me = journey.pointAt(session.snapshot?.distanceM ?? 0);
          return [{ point: { x: me.x + 3 * Math.cos(me.heading), z: me.z + 3 * Math.sin(me.heading), heading: me.heading }, speedMs: 9, riding: true }];
        },
      });
      readings.record({ powerW: 250 });
      session.start(80, COURSE);
      vi.advanceTimersByTime(300);
      expect(session.draft).toBeGreaterThan(0.2);
    });

    it.each([
      ['un coureur à pied', { sport: 'run' as const, activity: 'run' as const, riding: true }],
      ['un coureur garé', { sport: 'bike' as const, activity: 'idle' as const, riding: false }],
    ])('%s juste devant ne donne rien', (_, other) => {
      const { session, readings, journey } = setup({
        riders: () => {
          const me = journey.pointAt(session.snapshot?.distanceM ?? 0);
          return [{ point: { x: me.x + 2 * Math.cos(me.heading), z: me.z + 2 * Math.sin(me.heading), heading: me.heading }, speedMs: 3, ...other }];
        },
      });
      readings.record({ powerW: 250 });
      session.start(80, COURSE);
      vi.advanceTimersByTime(300);
      expect(session.draft).toBe(0);
    });
  });

  describe('pendant un segment chronométré', () => {
    it('sans aspiration pendant un segment : le temps est celui du coureur seul', () => {
      const run = (withLeader: boolean) => {
        const { session, readings, journey } = setup({
          solo: () => true,
          assist: () => 0.15,
          riders: () => {
            const me = journey.pointAt(session.snapshot?.distanceM ?? 0);
            return withLeader ? [{ point: { x: me.x + 3 * Math.cos(me.heading), z: me.z + 3 * Math.sin(me.heading), heading: me.heading }, speedMs: 9, riding: true }] : [];
          },
        });
        readings.record({ powerW: 250 });
        session.start(80, COURSE);
        vi.advanceTimersByTime(2000);
        const out = { draft: session.draft, speedKmh: session.snapshot!.speedKmh };
        session.stop();
        return out;
      };
      const behind = run(true);
      expect(behind.draft).toBe(0);
      expect(behind.speedKmh).toBe(run(false).speedKmh);
    });
  });

  describe('suivi', () => {
    const ahead = (journey: Journey, session: RideSession, aheadM: number): NearbyRider[] => {
      const me = journey.pointAt(session.snapshot?.distanceM ?? 0);
      return [{ point: { x: me.x + aheadM * Math.cos(me.heading), z: me.z + aheadM * Math.sin(me.heading), heading: me.heading }, speedMs: 9, riding: true }];
    };

    it("ajoute l'aide du suivi quand aucune vraie aspiration n'existe (le meneur est à 60 m)", () => {
      let assist = 0.15;
      const { session, readings, journey } = setup({ riders: () => ahead(journey, session, 60), assist: () => assist });
      readings.record({ powerW: 250 });
      session.start(80, COURSE);
      vi.advanceTimersByTime(300);
      expect(session.draft).toBeCloseTo(0.15, 5);
      assist = 0;
      vi.advanceTimersByTime(300);
      expect(session.draft).toBe(0);
    });

    it("garde la meilleure des deux : la vraie aspiration, plus forte, n'est pas diminuée", () => {
      const { session, readings, journey } = setup({ riders: () => ahead(journey, session, 3), assist: () => 0.15 });
      readings.record({ powerW: 250 });
      session.start(80, COURSE);
      vi.advanceTimersByTime(300);
      expect(session.draft).toBeGreaterThan(0.2);
    });

    it('démarre derrière le coureur rejoint : la distance 0 est ce point', () => {
      const { session, journey } = setup();
      const edge = [...COL_DES_ERABLES.edges.values()][3]!;
      const s = Math.min(100, edge.lengthM / 2);
      session.start(80, COURSE, { edgeId: edge.id, forward: true, s });
      expect(session.snapshot?.distanceM).toBe(0);
      expect(journey.locate(0).edgeId).toBe(edge.id);
      expect(journey.locate(0).s).toBeCloseTo(s - Math.min(10, s), 3);
    });
  });

  describe('rythme de groupe', () => {
    it("avance avec le rythme imposé, pas avec la puissance mesurée, et sans aspiration", () => {
      let steps = 0;
      const pacing = {
        rider: { ...DEFAULT_RIDER, massKg: 75 },
        advance: (ride: { advance: (dt: number, w: number) => unknown }) => {
          steps++;
          ride.advance(0.1, 200);
        },
      };
      const { session, readings, journey } = setup({
        riders: () => {
          const me = journey.pointAt(session.snapshot?.distanceM ?? 0);
          return [{ point: { x: me.x + 3 * Math.cos(me.heading), z: me.z + 3 * Math.sin(me.heading), heading: me.heading }, speedMs: 9, riding: true }];
        },
      });
      readings.record({ powerW: 0 }); // il ne pédale pas : le groupe avance quand même
      session.start(80, COURSE, undefined, pacing as never);
      expect(session.paced).toBe(true);
      expect(session.rider?.massKg).toBe(75); // la masse du coureur de référence, pas celle du coureur
      vi.advanceTimersByTime(500);
      expect(steps).toBeGreaterThan(0);
      expect(session.snapshot?.distanceM).toBeGreaterThan(0);
      expect(session.draft).toBe(0);
    });

    it('publie la position à l’instant exact du groupe, pas celle du dernier pas joué', () => {
      let ahead = 0;
      const pacing = {
        rider: DEFAULT_RIDER,
        advance: (ride: { advance: (dt: number, w: number) => unknown }) => {
          ride.advance(0.1, 200);
          return ahead;
        },
      };
      const { session } = setup();
      session.start(80, COURSE, undefined, pacing as never);
      vi.advanceTimersByTime(2000);
      const { distanceM, speedKmh } = session.snapshot!;
      ahead = 0.05;
      vi.advanceTimersByTime(100);
      const step = session.snapshot!.distanceM - distanceM;
      expect(step).toBeGreaterThan((speedKmh / 3.6) * 0.14);
    });

    it("rend la sortie à la puissance du coureur, et l'arrêt oublie le rythme", () => {
      const pacing = { rider: DEFAULT_RIDER, advance: vi.fn() };
      const { session } = setup();
      session.start(80, COURSE, undefined, pacing as never);
      session.releasePacing();
      expect(session.paced).toBe(false);
      session.stop();
      session.start(80, COURSE, undefined, pacing as never);
      session.stop();
      expect(session.paced).toBe(false);
    });
  });

  describe('recalage du rythme de groupe', () => {
    it("repart du début du parcours avec le nouveau rythme, et le rattrape au pas suivant", () => {
      const first = { rider: DEFAULT_RIDER, advance: (ride: { advance: (dt: number, w: number) => unknown }) => void ride.advance(0.1, 200) };
      const { session, readings, journey } = setup();
      readings.record({ powerW: 0 });
      session.start(80, COURSE, undefined, first as never);
      vi.advanceTimersByTime(1000);
      const before = session.snapshot!.distanceM;
      expect(before).toBeGreaterThan(0);
      // Le nouveau rythme rejoue d'un trait 30 s de groupe : la sortie y est tout de suite.
      let played = false;
      const second = {
        rider: { ...DEFAULT_RIDER, massKg: 70 },
        advance: (ride: { advance: (dt: number, w: number) => unknown }) => {
          if (played) return;
          played = true;
          for (let i = 0; i < 300; i++) ride.advance(0.1, 250);
        },
      };
      session.repace(second as never);
      expect(session.snapshot!.distanceM).toBe(0); // le trajet repart du début
      expect(journey.locate(0).s).toBe(0);
      expect(session.rider?.massKg).toBe(70);
      vi.advanceTimersByTime(200);
      expect(session.snapshot!.distanceM).toBeGreaterThan(before);
    });

    /** Un rythme qui rejoue d'un trait `seconds` de groupe à son premier pas, puis avance de 0,1 s à chaque pas. */
    const replaying = (seconds: number) => {
      let played = false;
      return {
        rider: DEFAULT_RIDER,
        advance: (ride: { advance: (dt: number, w: number) => unknown }) => {
          const steps = played ? 1 : seconds * 10;
          played = true;
          for (let i = 0; i < steps; i++) ride.advance(0.1, 250);
          return 0;
        },
      };
    };

    it('un rejeu qui arrive plus court ne fait pas reculer la distance enregistrée, échauffement compris', () => {
      const { session } = setup();
      const recorded: number[] = [];
      session.on('tick', (f) => recorded.push(f.recordedM));
      session.start(80, COURSE, undefined, replaying(60) as never, 3200);
      vi.advanceTimersByTime(1000);
      const before = recorded.at(-1)!;
      session.repace(replaying(20) as never);
      vi.advanceTimersByTime(100);
      expect(session.snapshot!.distanceM).toBeLessThan(before - 3200); // le trajet, lui, est bien plus court
      expect(recorded.at(-1)).toBe(before);
      const short = session.snapshot!.distanceM;
      vi.advanceTimersByTime(2000);
      expect(recorded.at(-1)! - before).toBeCloseTo(session.snapshot!.distanceM - short, 6); // puis elle reprend avec le trajet
      expect(recorded).toEqual([...recorded].sort((a, b) => a - b));
    });

    it('deux recalages sans pas entre eux, en pause, ne font pas non plus reculer la distance', () => {
      const { session } = setup();
      const recorded: number[] = [];
      session.on('tick', (f) => recorded.push(f.recordedM));
      session.start(80, COURSE, undefined, replaying(60) as never);
      vi.advanceTimersByTime(1000);
      const before = recorded.at(-1)!;
      session.pause();
      session.repace(replaying(20) as never);
      session.repace(replaying(10) as never);
      session.resume();
      vi.advanceTimersByTime(100);
      expect(recorded.at(-1)).toBe(before);
      // Une sortie suivante repart de sa propre distance.
      session.stop();
      session.start(80, COURSE);
      vi.advanceTimersByTime(100);
      expect(recorded.at(-1)).toBe(0);
    });

    it('le recalage garde le dénivelé affiché', () => {
      const { session } = setup();
      session.start(80, COURSE, undefined, replaying(300) as never);
      vi.advanceTimersByTime(60_000);
      const climbed = session.climbM;
      expect(climbed).toBeGreaterThan(0);
      session.repace(replaying(20) as never);
      expect(session.climbM).toBe(climbed);
      vi.advanceTimersByTime(100);
      expect(session.climbM).toBe(climbed);
    });

    it("ne fait rien hors séance de groupe : une sortie libre garde sa distance", () => {
      const { session, readings } = setup();
      readings.record({ powerW: 250 });
      session.start(80, COURSE);
      vi.advanceTimersByTime(1000);
      const d = session.snapshot!.distanceM;
      session.repace({ rider: DEFAULT_RIDER, advance: vi.fn() } as never);
      expect(session.snapshot!.distanceM).toBe(d);
      expect(session.paced).toBe(false);
    });
  });

  describe('bascule dans le groupe et distance enregistrée', () => {
    const pacing = { rider: DEFAULT_RIDER, advance: () => 0 };
    const pedal = (readings: SensorReadings, halfSeconds = 20) => {
      for (let i = 0; i < halfSeconds; i++) {
        readings.record({ powerW: 250, cadenceRpm: 90 });
        vi.advanceTimersByTime(500);
      }
    };

    it('bascule dans le groupe : le trajet repart de 0, la distance enregistrée continue', () => {
      const { session, readings } = setup();
      const frames: RideFrame[] = [];
      const moved = vi.fn();
      session.on('tick', (f) => frames.push(f));
      session.on('relocated', moved);
      session.start(72, COURSE);
      pedal(readings);
      const before = frames.at(-1)!.recordedM;
      expect(before).toBeGreaterThan(20);
      session.switchToGroup(COURSE, pacing);
      vi.advanceTimersByTime(100);
      expect(moved).toHaveBeenCalledTimes(1);
      expect(session.paced).toBe(true);
      expect(frames.at(-1)!.snapshot.distanceM).toBe(0);
      expect(frames.at(-1)!.recordedM).toBeCloseTo(before, 0);
    });

    it('départ sans sortie en cours : reprend la distance déjà enregistrée', () => {
      const { session } = setup();
      const frames: RideFrame[] = [];
      session.on('tick', (f) => frames.push(f));
      session.start(72, COURSE, undefined, pacing, 3200);
      vi.advanceTimersByTime(100);
      expect(frames.at(-1)!.recordedM).toBe(3200);
    });

    it('un départ qui reprend une distance est un trajet déplacé, annoncé après le départ', () => {
      const { session } = setup();
      const events: string[] = [];
      session.on('started', () => events.push('started'));
      session.on('relocated', () => events.push('relocated'));
      session.start(72, COURSE, undefined, pacing, 3200);
      expect(events).toEqual(['started', 'relocated']);
      session.stop();
      events.length = 0;
      session.start(72, COURSE); // une sortie ordinaire repart de 0, sans saut à signaler
      expect(events).toEqual(['started']);
      const frames: RideFrame[] = [];
      session.on('tick', (f) => frames.push(f));
      vi.advanceTimersByTime(100);
      expect(frames.at(-1)!.recordedM).toBe(0);
    });

    it('la bascule garde le dénivelé déjà monté, sans compter le saut d’altitude', () => {
      const { session, readings } = setup();
      session.start(72, COURSE);
      pedal(readings, 600);
      const climbed = session.climbM;
      expect(climbed).toBeGreaterThan(0);
      session.switchToGroup(COURSE, pacing);
      vi.advanceTimersByTime(100);
      expect(session.climbM).toBe(climbed);
    });

    it('sans effet hors sortie, ou déjà au rythme d’un groupe', () => {
      const { session, readings } = setup();
      const moved = vi.fn();
      session.on('relocated', moved);
      session.switchToGroup(COURSE, pacing);
      expect(session.active).toBe(false);
      const playing = { rider: DEFAULT_RIDER, advance: (ride: { advance: (dt: number, w: number) => unknown }) => void ride.advance(0.1, 200) };
      session.start(72, COURSE, undefined, playing as never);
      pedal(readings, 4);
      const d = session.snapshot!.distanceM;
      session.switchToGroup(COURSE, pacing);
      expect(session.snapshot!.distanceM).toBe(d);
      expect(moved).not.toHaveBeenCalled();
    });
  });
});

describe('RideSession en balade', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const pedal = (s: ReturnType<typeof setup>, powerW: number, seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      s.readings.record({ powerW, cadenceRpm: 90 });
      vi.advanceTimersByTime(1000);
    }
  };
  const frames = (s: ReturnType<typeof setup>) => {
    const out: RideFrame[] = [];
    s.session.on('tick', (f) => out.push(f));
    return out;
  };

  it('l’aide multiplie la puissance simulée, pas la puissance publiée', () => {
    const run = (powerW: number, boost?: number) => {
      const s = setup(boost ? { boost: () => boost } : {});
      const seen = frames(s);
      s.session.start(80, COURSE);
      pedal(s, powerW, 10);
      const distanceM = s.session.snapshot!.distanceM;
      s.session.stop();
      return { distanceM, powerW: seen.at(-1)!.powerW };
    };
    const helped = run(200, 1.5);
    expect(helped.distanceM).toBeCloseTo(run(300).distanceM, 5);
    expect(helped.powerW).toBe(200);
  });

  it('repart de la ligne sans rythme imposé ; la distance enregistrée continue', () => {
    const s = setup();
    const seen = frames(s);
    s.session.start(80, COURSE);
    pedal(s, 250, 20);
    const before = seen.at(-1)!.recordedM;
    const relocated = vi.fn();
    s.session.on('relocated', relocated);
    s.session.joinCourse(COURSE, 72, 0);
    expect(relocated).toHaveBeenCalled();
    expect(s.session.paced).toBe(false);
    expect(s.session.rider?.massKg).toBe(72);
    expect(s.session.snapshot?.distanceM).toBe(0);
    pedal(s, 250, 1);
    expect(seen.at(-1)!.recordedM).toBeGreaterThan(before);
    expect(seen.at(-1)!.recordedM).toBeLessThan(before + 20);
  });

  it('rejoint en route : l’enregistrement ne compte que ce qu’on a roulé', () => {
    const s = setup();
    const seen = frames(s);
    s.session.start(80, COURSE, undefined, undefined, 0, 800);
    expect(s.session.snapshot?.distanceM).toBe(800);
    pedal(s, 250, 1);
    expect(seen.at(-1)!.recordedM).toBeLessThan(20);
    const before = seen.at(-1)!.recordedM;
    s.session.joinCourse(COURSE, 80, 2000);
    pedal(s, 250, 1);
    expect(s.session.snapshot!.distanceM).toBeGreaterThan(2000);
    expect(seen.at(-1)!.recordedM).toBeLessThan(before + 20);
  });
});

describe('RideSession : les routes d’une balade rejointe en route', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('ne sont pas créditées : seules celles parcourues après le point d’arrivée comptent', () => {
    const s = setup();
    const pedal = () => {
      s.readings.record({ powerW: 250, cadenceRpm: 90 });
      vi.advanceTimersByTime(1000);
    };
    s.session.start(80, COURSE, undefined, undefined, 0, 5000);
    pedal();
    expect(s.journey.riddenRoads(s.session.snapshot!.distanceM)).toEqual([]);
    s.session.joinCourse(COURSE, 80, 8000);
    pedal();
    expect(s.journey.riddenRoads(s.session.snapshot!.distanceM)).toEqual([]);
    s.session.joinCourse(COURSE, 80, 0); // de la ligne : tout compte
    s.journey.update(20_000);
    expect(s.journey.riddenRoads(20_000).length).toBeGreaterThan(0);
  });
});
