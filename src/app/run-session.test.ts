import { afterEach, describe, expect, it, vi } from 'vitest';
import { RunSession, type RunCourse, type RunFrame } from './run-session';

function setup(reading: { speedMs: number; cadenceSpm?: number; inclinePct?: number; powerW?: number; steps?: boolean } = { speedMs: 3 }) {
  let now = 0;
  const courses: string[] = [];
  const course: RunCourse = {
    name: 'plat',
    gradeAt: () => 0,
    altitudeAt: (d) => d * 0.02, // 2 % de montée régulière
    setCourse: (id) => void courses.push(id),
  };
  const input = { ...reading };
  const session = new RunSession({ course, reading: () => input, clock: () => now });
  const frames: RunFrame[] = [];
  session.on('tick', (f) => frames.push(f));
  /** Avance l'horloge de `s` secondes, pas de 100 ms. */
  const run = (s: number) => {
    for (let i = 0; i < s * 10; i++) {
      now += 100;
      session.tick();
    }
  };
  return { session, frames, courses, input, run };
}

afterEach(() => vi.useRealTimers());

describe('RunSession', () => {
  it('attend que le capteur de foulée mesure une course pour la juger partie, puis le reste', () => {
    const { session, input, run } = setup({ speedMs: 3, steps: false });
    session.start('plat');
    run(10);
    expect(session.frame!.underway).toBe(false);
    // La marche jusqu'au tapis n'est pas un départ.
    Object.assign(input, { speedMs: 1.2, cadenceSpm: 105, steps: true });
    run(30);
    expect(session.frame!.underway).toBe(false);
    Object.assign(input, { speedMs: 3, cadenceSpm: 170 });
    run(6);
    expect(session.frame!.underway).toBe(true);
    Object.assign(input, { speedMs: 0, steps: false });
    run(10);
    expect(session.frame!.underway).toBe(true);
    session.stop();
  });

  it('sans capteur de foulée, la course part avec la bande', () => {
    const { session, input, run } = setup({ speedMs: 0 });
    session.start('plat');
    run(5);
    expect(session.frame!.underway).toBe(false);
    input.speedMs = 2;
    run(6);
    expect(session.frame!.underway).toBe(true);
    session.stop();
  });

  it('démarre au départ du parcours choisi, avec un coureur par défaut complété', () => {
    const { session, courses } = setup();
    const started = vi.fn();
    session.on('started', started);
    session.start('montagne', { massKg: 62 });
    expect(session.active).toBe(true);
    expect(courses).toEqual(['montagne']);
    expect(started).toHaveBeenCalledWith(expect.objectContaining({ massKg: 62, heightM: 1.75 }));
    session.start('plat'); // déjà en course : sans effet
    expect(courses).toEqual(['montagne']);
    session.stop();
  });

  it('avance à la vitesse des capteurs et compte le dénivelé', () => {
    const { session, run } = setup({ speedMs: 3, cadenceSpm: 170 });
    session.start('plat');
    run(60);
    const f = session.frame!;
    expect(f.snapshot.speedKmh).toBeCloseTo(10.8, 5);
    expect(f.snapshot.distanceM).toBeGreaterThan(170);
    expect(f.snapshot.cadenceSpm).toBe(170);
    expect(session.climbM).toBeGreaterThan(3);
    session.stop();
  });

  it('donne la zone d’allure et la part du seuil (seuil par défaut : 5:00 /km)', () => {
    const { session, run } = setup({ speedMs: 1000 / 300 });
    session.start('plat');
    run(10);
    expect(session.frame!.zone?.id).toBe('z4');
    expect(session.frame!.thresholdRatio).toBeCloseTo(1, 3);
    session.stop();
  });

  it('prend la puissance du capteur de foulée quand il y en a une, sinon l’estimation', () => {
    const measured = setup({ speedMs: 3, powerW: 251.6 });
    measured.session.start('plat');
    measured.run(5);
    expect(measured.session.frame!.powerW).toBe(252);
    expect(measured.session.frame!.measuredPowerW).toBe(252);
    measured.session.stop();
    const estimated = setup({ speedMs: 3 });
    estimated.session.start('plat');
    estimated.run(5);
    expect(estimated.session.frame!.powerW).toBeGreaterThan(150);
    expect(estimated.session.frame!.measuredPowerW).toBeUndefined();
    estimated.session.stop();
  });

  it('sans mesure, le coureur s’arrête sur place, sans zone ; il repart avec la bande', () => {
    const { session, run, input } = setup({ speedMs: 3 });
    session.start('plat');
    run(5);
    input.speedMs = 0;
    run(5);
    expect(session.frame!.snapshot.speedKmh).toBe(0);
    expect(session.frame!.zone).toBeUndefined();
    input.speedMs = 3;
    run(5);
    expect(session.frame!.snapshot.speedKmh).toBeGreaterThan(10);
    session.stop();
  });

  it('s’arrête en donnant sa distance ; plus de pas ensuite', () => {
    const { session, run, frames } = setup({ speedMs: 3 });
    const stopped = vi.fn();
    session.on('stopped', stopped);
    session.start('plat');
    run(10);
    session.stop();
    expect(stopped).toHaveBeenCalledWith(expect.any(Number));
    expect(stopped.mock.calls[0]![0]).toBeGreaterThan(25);
    expect(session.active).toBe(false);
    expect(session.frame).toBeUndefined();
    const n = frames.length;
    run(1);
    expect(frames).toHaveLength(n);
  });

  it('avance seule toutes les 100 ms', () => {
    vi.useFakeTimers();
    const { session, frames } = setup();
    session.start('plat');
    vi.advanceTimersByTime(1000);
    expect(frames).toHaveLength(10);
    session.stop();
    vi.advanceTimersByTime(1000);
    expect(frames).toHaveLength(10);
  });
});
