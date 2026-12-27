import { describe, expect, it } from 'vitest';
import { DRIVETRAIN_FACTOR, LegBalance, sampleFrom } from './balance';

describe('sampleFrom', () => {
  it('capteur des deux côtés : la part qu’il envoie, sans le trainer', () => {
    expect(sampleFrom({ side: 'both', meterW: 200, meterLeftPct: 47, factor: 1 })).toEqual({ leftW: 94, totalW: 200 });
  });

  it('capteur gauche : la moitié de sa puissance, ramenée au trainer', () => {
    // Le capteur double sa jambe : 210 W affichés, 105 W à gauche.
    const s = sampleFrom({ side: 'left', meterW: 210, trainerW: 200, factor: 0.975 })!;
    expect(s.totalW).toBe(200);
    expect(s.leftW).toBeCloseTo(102.4, 1);
  });

  it('capteur droit : la gauche est ce qui reste au trainer', () => {
    const s = sampleFrom({ side: 'right', meterW: 200, trainerW: 200, factor: 1 })!;
    expect(s).toEqual({ leftW: 100, totalW: 200 });
    expect(sampleFrom({ side: 'right', meterW: 180, trainerW: 200, factor: 1 })!.leftW).toBe(110);
  });

  it('rien à tirer en roue libre, sans trainer, ou sans équilibre envoyé', () => {
    expect(sampleFrom({ side: 'left', meterW: 0, trainerW: 200, factor: 1 })).toBeUndefined();
    expect(sampleFrom({ side: 'left', meterW: 200, trainerW: 10, factor: 1 })).toBeUndefined();
    expect(sampleFrom({ side: 'left', meterW: 200, factor: 1 })).toBeUndefined();
    expect(sampleFrom({ side: 'both', meterW: 200, factor: 1 })).toBeUndefined();
  });

  it('la perte de chaîne par défaut est de quelques pour cent', () => {
    expect(DRIVETRAIN_FACTOR).toBeGreaterThan(0.95);
    expect(DRIVETRAIN_FACTOR).toBeLessThan(1);
  });
});

describe('LegBalance', () => {
  const fill = (b: LegBalance, from: number, n: number, leftW: number, totalW = 200) => {
    for (let i = 0; i < n; i++) b.add(from + i * 1000, { leftW, totalW });
  };

  it('attend assez de mesures, puis rend la part de gauche', () => {
    const b = new LegBalance(30_000, 10);
    fill(b, 0, 9, 96);
    expect(b.leftPct(8000)).toBeUndefined();
    b.add(9000, { leftW: 96, totalW: 200 });
    expect(b.leftPct(9000)).toBeCloseTo(48);
  });

  it('pèse par la puissance et oublie ce qui sort de la fenêtre', () => {
    const b = new LegBalance(30_000, 3);
    fill(b, 0, 10, 40, 100); // 40 %
    fill(b, 40_000, 10, 180, 300); // 60 %
    expect(b.leftPct(49_000)).toBeCloseTo(60);
  });

  it('se tait quelques secondes après le dernier coup de pédale', () => {
    const b = new LegBalance(30_000, 3);
    fill(b, 0, 5, 100);
    expect(b.leftPct(8000)).toBeCloseTo(50);
    expect(b.leftPct(10_000)).toBeUndefined();
  });

  it('refuse une part invraisemblable : le réglage du côté est faux', () => {
    const b = new LegBalance(30_000, 3);
    fill(b, 0, 5, 10);
    expect(b.leftPct(4000)).toBeUndefined();
  });

  it('repart de zéro après clear', () => {
    const b = new LegBalance(30_000, 3);
    fill(b, 0, 5, 100);
    b.clear();
    expect(b.leftPct(4000)).toBeUndefined();
  });
});
