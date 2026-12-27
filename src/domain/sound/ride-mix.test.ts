import { describe, expect, it } from 'vitest';
import type { Ground } from './ground';
import { rideMix } from './ride-mix';

const at = (kmh: number, o: { ground?: Ground; cadenceRpm?: number; powerW?: number; onFoot?: boolean } = {}) =>
  rideMix({ speedMs: kmh / 3.6, cadenceRpm: 85, ground: 'asphalt', ...o });
const levels = (m: ReturnType<typeof rideMix>) => [m.pedal, m.cobbles];

describe('rideMix', () => {
  it('jambes arrêtées et vélo arrêté, ou mesure absurde : silence', () => {
    for (const v of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(levels(rideMix({ speedMs: v, cadenceRpm: 0, ground: 'cobbles' }))).toEqual([0, 0]);
    }
    for (const cadenceRpm of [0, 5, -3, Number.NaN, Number.POSITIVE_INFINITY]) expect(at(30, { cadenceRpm }).pedal).toBe(0);
  });

  it('le pédalage suit les jambes : il défile et bat avec la cadence', () => {
    const [slow, mid, fast] = [at(30, { cadenceRpm: 50 }), at(30, { cadenceRpm: 85 }), at(30, { cadenceRpm: 110 })] as const;
    for (const k of ['pedal', 'pedalRate', 'strokeHz'] as const) expect(mid[k]).toBeGreaterThan(slow[k]);
    for (const k of ['pedalRate', 'strokeHz'] as const) expect(fast[k]).toBeGreaterThan(mid[k]);
    expect(mid.pedalRate).toBe(1);
    // Deux poussées par tour de pédalier : 90 tr/min battent 3 fois par seconde.
    expect(at(30, { cadenceRpm: 90 }).strokeHz).toBe(3);
  });

  it('la vitesse n’y change rien : à cadence égale, même pédalage à 8 comme à 45 km/h', () => {
    const [a, b] = [at(8), at(45)] as const;
    expect([a.pedal, a.pedalRate, a.strokeHz]).toEqual([b.pedal, b.pedalRate, b.strokeHz]);
  });

  it('roue libre : la cadence à zéro coupe le pédalage, même si le trainer dit encore des watts', () => {
    const free = at(30, { cadenceRpm: 0, powerW: 120, ground: 'cobbles' });
    expect(free.pedal).toBe(0);
    expect(free.cobbles).toBeGreaterThan(0.5);
  });

  it('sans capteur de cadence, les watts disent qu’il pédale, à une cadence courante', () => {
    const power = rideMix({ speedMs: 8, powerW: 150, ground: 'asphalt' });
    expect(power.pedal).toBeGreaterThan(0.5);
    expect(power.strokeHz).toBeCloseTo(80 / 30);
    expect(rideMix({ speedMs: 8, powerW: 0, ground: 'asphalt' }).pedal).toBe(0);
  });

  it('jambes arrêtées et vélo lancé : la roue libre, plus vive quand on va vite ; muette en pédalant, à l’arrêt et à pied', () => {
    const [slow, fast] = [at(10, { cadenceRpm: 0 }), at(30, { cadenceRpm: 0 })] as const;
    expect(slow.freewheel).toBeGreaterThan(0);
    expect(fast.freewheel).toBeGreaterThan(slow.freewheel);
    expect(fast.freewheelRate).toBeGreaterThan(slow.freewheelRate);
    expect(rideMix({ speedMs: 8, powerW: 0, ground: 'asphalt' }).freewheel).toBeGreaterThan(0);
    for (const m of [at(30), at(2, { cadenceRpm: 0 }), at(30, { cadenceRpm: 0, ground: 'cabin' }), at(14, { cadenceRpm: 0, onFoot: true })]) expect(m.freewheel).toBe(0);
    for (const m of [at(100, { cadenceRpm: 0 }), at(5, { cadenceRpm: 0 })]) {
      expect(m.freewheel).toBeLessThanOrEqual(1);
      expect(m.freewheelRate).toBeGreaterThanOrEqual(0.6);
      expect(m.freewheelRate).toBeLessThanOrEqual(1.4);
    }
  });

  it('les pavés ne sonnent que sur les pavés', () => {
    expect(at(30, { ground: 'cobbles' }).cobbles).toBeGreaterThan(0.5);
    expect(at(30).cobbles).toBe(0);
  });

  it('en cabine comme à pied, rien', () => {
    expect(levels(at(30, { ground: 'cabin' }))).toEqual([0, 0]);
    expect(levels(at(14, { onFoot: true, ground: 'cobbles' }))).toEqual([0, 0]);
  });

  it('jamais au-dessus de 1, sur aucun sol, à 100 km/h et à 200 tr/min', () => {
    for (const ground of ['asphalt', 'rough', 'concrete', 'cobbles', 'snowy', 'sky'] as const) {
      const m = at(100, { ground, cadenceRpm: 200 });
      for (const l of levels(m)) expect(l).toBeLessThanOrEqual(1);
      expect(m.pedalRate).toBeLessThanOrEqual(1.4);
      expect(m.strokeHz).toBeLessThanOrEqual(6);
    }
  });
});

describe('rideMix, le pneu', () => {
  it('il suit la vitesse : plus fort et plus aigu quand on va vite, plein à 30 km/h', () => {
    const [slow, full, fast] = [at(8), at(30), at(60)] as const;
    expect(slow.tyre).toBeGreaterThan(0);
    expect(full.tyre).toBeGreaterThan(slow.tyre);
    expect(full.tyre).toBeCloseTo(1);
    expect(full.tyreRate).toBeCloseTo(1);
    expect(fast.tyre).toBe(1);
    expect(fast.tyreRate).toBeGreaterThan(full.tyreRate);
    for (const m of [at(4), at(120)]) {
      expect(m.tyreRate).toBeGreaterThanOrEqual(0.7);
      expect(m.tyreRate).toBeLessThanOrEqual(1.3);
    }
  });

  it('il roule que l’on pédale ou non', () => {
    expect(at(30, { cadenceRpm: 0 }).tyre).toBe(at(30, { cadenceRpm: 95 }).tyre);
  });

  it('muet à l’arrêt, au pas, en cabine, à pied et sur une mesure absurde', () => {
    for (const m of [at(0), at(3), at(30, { ground: 'cabin' }), at(14, { onFoot: true }), at(Number.NaN), at(Number.POSITIVE_INFINITY)]) expect(m.tyre).toBe(0);
  });
});
