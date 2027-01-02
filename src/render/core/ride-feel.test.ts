import { describe, expect, it } from 'vitest';
import { chaseStart, FOV_BASE, fovFor, LOOK_FOLLOW, lookHeight, pelvisSway, SEATED_STATE, standingStep, strokeVariation, swayVariation, type StandingInput, type StandingState } from './ride-feel';

describe('fovFor', () => {
  it('vaut le champ de base à plat et à vitesse tranquille', () => {
    expect(fovFor(0, 20)).toBeCloseTo(FOV_BASE, 9);
  });

  it('se resserre en montée, de plus en plus, puis plafonne à 10 %', () => {
    expect(fovFor(5, 20)).toBeLessThan(fovFor(0, 20));
    expect(fovFor(10, 20)).toBeLessThan(fovFor(5, 20));
    expect(fovFor(14, 20)).toBeCloseTo(fovFor(10, 20), 9);
  });

  it("s'élargit en descente et à grande vitesse", () => {
    expect(fovFor(-8, 20)).toBeGreaterThan(fovFor(0, 20));
    expect(fovFor(0, 60)).toBeGreaterThan(fovFor(0, 20));
  });

  it('reste dans une plage où le décor ne se déforme pas', () => {
    for (const g of [-20, -10, 0, 10, 20]) for (const v of [0, 30, 80]) {
      const f = fovFor(g, v);
      expect(f).toBeGreaterThan(45);
      expect(f).toBeLessThan(72);
    }
  });
});

describe('lookHeight', () => {
  it('à plat, regarde à la hauteur des yeux', () => {
    expect(lookHeight(100, 100)).toBeCloseTo(101.05, 9);
  });

  it('en côte, vise plus haut ; en descente, plus bas ; d\'une part seulement de la pente', () => {
    expect(lookHeight(100, 102)).toBeGreaterThan(lookHeight(100, 100));
    expect(lookHeight(100, 98)).toBeLessThan(lookHeight(100, 100));
    expect(lookHeight(100, 102) - lookHeight(100, 100)).toBeCloseTo(2 * LOOK_FOLLOW, 9);
  });
});

describe('pelvisSway', () => {
  it('le bassin ne bouge pas quand on ne pédale pas', () => {
    expect(pelvisSway(0, 250, 250)).toBe(0);
  });

  it('il bouge davantage quand on appuie, sans jamais dépasser le plein balancier', () => {
    const easy = pelvisSway(90, 100, 250);
    const hard = pelvisSway(90, 300, 250);
    expect(easy).toBeGreaterThan(0.5);
    expect(hard).toBeGreaterThan(easy);
    expect(pelvisSway(90, 900, 250)).toBe(1);
  });

  it('sans FTP (autres coureurs), il a une ampleur moyenne', () => {
    expect(pelvisSway(90)).toBeGreaterThan(pelvisSway(90, 50, 250));
    expect(pelvisSway(90)).toBeLessThan(1);
  });
});

describe('swayVariation', () => {
  /** Une minute de route, à 30 images par seconde. */
  const minute = (seed: number) => Array.from({ length: 1800 }, (_, i) => swayVariation(i / 30, seed));

  it('fait varier l’ampleur sans jamais dépasser le réglage, ni trop l’affaiblir', () => {
    for (const seed of [0, 1.3, 4, 250]) {
      const values = minute(seed);
      expect(Math.max(...values)).toBeLessThanOrEqual(1);
      expect(Math.min(...values)).toBeGreaterThanOrEqual(0.7);
      expect(Math.max(...values)).toBeGreaterThan(0.95);
      expect(Math.min(...values)).toBeLessThan(0.76);
    }
  });

  it('change en douceur, et pas au même moment d’un coureur à l’autre', () => {
    const values = minute(0);
    for (let i = 1; i < values.length; i++) expect(Math.abs(values[i]! - values[i - 1]!)).toBeLessThan(0.02);
    const other = minute(2.4);
    expect(Math.max(...values.map((v, i) => Math.abs(v - other[i]!)))).toBeGreaterThan(0.1);
  });
});

describe('strokeVariation', () => {
  const peaks = (seed: number) => Array.from({ length: 200 }, (_, i) => strokeVariation(i, seed, 0.65));

  it('donne à chaque coup de pédale sa propre ampleur, entre le plancher et le plein', () => {
    const values = peaks(0);
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0.65);
    expect(Math.max(...values)).toBeLessThanOrEqual(1);
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.25);
    const changed = values.filter((v, i) => i > 0 && Math.abs(v - values[i - 1]!) > 0.03);
    expect(changed.length).toBeGreaterThan(120);
  });

  it('passe en douceur d’un coup au suivant, pareil à chaque fois, et autrement d’un coureur à l’autre', () => {
    for (let x = 0; x < 20; x += 0.02) expect(Math.abs(strokeVariation(x + 0.02, 0, 0.65) - strokeVariation(x, 0, 0.65))).toBeLessThan(0.02);
    expect(peaks(0)).toEqual(peaks(0));
    expect(peaks(1)).not.toEqual(peaks(0));
  });
});

describe('standingStep', () => {
  const FTP = 250;
  const run = (from: StandingState, m: Partial<StandingInput>, seconds: number) => {
    let s = from;
    for (let t = 0; t < seconds; t += 0.1) s = standingStep(s, { gradePct: 0, cadenceRpm: 90, powerW: 200, ftpW: FTP, ...m }, 0.1);
    return s;
  };

  it('reste assis à plat à puissance normale', () => {
    expect(run(SEATED_STATE, {}, 30).on).toBe(false);
  });

  it('se lève dans une côte raide à cadence basse, après un délai', () => {
    expect(run(SEATED_STATE, { gradePct: 9, cadenceRpm: 55 }, 1).on).toBe(false);
    expect(run(SEATED_STATE, { gradePct: 9, cadenceRpm: 55 }, 3).on).toBe(true);
  });

  it("ne se lève pas quand on moulines en côte ou à l'arrêt", () => {
    expect(run(SEATED_STATE, { gradePct: 9, cadenceRpm: 95 }, 30).on).toBe(false);
    expect(run(SEATED_STATE, { gradePct: 9, cadenceRpm: 0 }, 30).on).toBe(false);
  });

  it('se lève sur un pic de puissance, sur le plat comme en descente', () => {
    expect(run(SEATED_STATE, { gradePct: 0, powerW: 700, cadenceRpm: 105 }, 3).on).toBe(true);
    expect(run(SEATED_STATE, { gradePct: -6, powerW: 700, cadenceRpm: 105 }, 3).on).toBe(true);
  });

  it('ne se lève pas pour un pic trop bref ou trop faible', () => {
    expect(run(SEATED_STATE, { powerW: 700, cadenceRpm: 105 }, 0.3).on).toBe(false);
    expect(run(SEATED_STATE, { powerW: 300, cadenceRpm: 105 }, 30).on).toBe(false);
  });

  it('sans FTP connu, seule la côte compte', () => {
    expect(run(SEATED_STATE, { powerW: 900, ftpW: 0 }, 10).on).toBe(false);
  });

  it("se rassoit quand la pente s'adoucit, sans hésiter entre les deux seuils", () => {
    const up = run(SEATED_STATE, { gradePct: 9, cadenceRpm: 55 }, 3);
    expect(run(up, { gradePct: 6, cadenceRpm: 55 }, 30).on).toBe(true);
    expect(run(up, { gradePct: 2, cadenceRpm: 55 }, 4).on).toBe(false);
  });

  it('se rassoit quand le sprint retombe', () => {
    const up = run(SEATED_STATE, { powerW: 700, cadenceRpm: 105 }, 3);
    expect(run(up, { powerW: 200, cadenceRpm: 95 }, 5).on).toBe(false);
  });

  it('se rassoit dès que la puissance passe sous 140 % de la FTP', () => {
    const up = run(SEATED_STATE, { powerW: 700, cadenceRpm: 105 }, 3);
    expect(run(up, { powerW: 1.2 * FTP, cadenceRpm: 95 }, 8).on).toBe(false);
  });

  it('un bref écart ne change rien', () => {
    const up = run(SEATED_STATE, { gradePct: 9, cadenceRpm: 55 }, 3);
    expect(run(run(up, { gradePct: 2, cadenceRpm: 55 }, 1), { gradePct: 9, cadenceRpm: 55 }, 5).on).toBe(true);
  });
});

describe('chaseStart', () => {
  it('pose de départ de la poursuite : derrière, au-dessus, regard un peu plongeant sur le plat', () => {
    const c = chaseStart(0, 0);
    expect(c).toMatchObject({ backM: 4.4, upM: 1.85, fovDeg: 58 });
    expect(c.pitchRad).toBeCloseTo(Math.atan2(lookHeight(0, 0) - 1.85, 4.4 + 14), 6);
    expect(c.pitchRad).toBeLessThan(0);
  });

  it('en côte le regard se relève, en descente il plonge', () => {
    expect(chaseStart(10, 12).pitchRad).toBeGreaterThan(chaseStart(10, 10).pitchRad);
    expect(chaseStart(10, 8).pitchRad).toBeLessThan(chaseStart(10, 10).pitchRad);
  });
});
