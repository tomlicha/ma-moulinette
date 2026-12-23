import { describe, expect, it } from 'vitest';
import { LaneMotion } from './lane-motion';

const BASE = -1.6;
const OUT = -0.5;

/** Fait avancer `motion` de `seconds` secondes vers la cible donnée à chaque instant ; `each` voit chaque pas. */
function run(motion: LaneMotion, seconds: number, target: number | ((t: number) => number), each?: () => void, dt = 1 / 60) {
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    motion.step(dt, typeof target === 'number' ? target : target(i * dt), BASE);
    each?.();
  }
}

describe('LaneMotion', () => {
  it('part sans à-coup', () => {
    const m = new LaneMotion(BASE);
    m.step(1 / 60, OUT, BASE);
    expect(Math.abs(m.velocityMs)).toBeLessThan(0.05);
  });

  it('arrive en moins de 2 s, sans claquer : assez écarté à 1 s, jamais au-delà de la cible', () => {
    const m = new LaneMotion(BASE);
    let widest = BASE;
    const see = () => (widest = Math.max(widest, m.offsetM));
    run(m, 0.8, OUT, see);
    expect(m.offsetM).toBeLessThan(-0.6);
    run(m, 0.2, OUT, see);
    expect(m.offsetM).toBeGreaterThan(-0.9);
    run(m, 1, OUT, see);
    expect(Math.abs(m.offsetM - OUT)).toBeLessThan(0.06);
    run(m, 2, OUT, see);
    expect(widest).toBeLessThanOrEqual(-0.49);
  });

  it('reste sous la ligne avec des pas de 0,1 s (onglet qui reprend)', () => {
    const m = new LaneMotion(BASE);
    run(m, 5, -0.4, () => expect(m.offsetM).toBeLessThanOrEqual(-0.4), 0.1);
    expect(m.offsetM).toBeCloseTo(-0.4, 1);
  });

  it('serre à droite tout de suite, même en passant de l’autre côté de sa place', () => {
    const m = new LaneMotion(BASE);
    run(m, 4, OUT);
    run(m, 0.6, -2.6);
    expect(m.offsetM).toBeLessThan(-0.8);
  });

  it('attend avant de se rabattre', () => {
    const m = new LaneMotion(BASE);
    run(m, 4, OUT);
    run(m, 0.7, BASE);
    expect(m.offsetM).toBeGreaterThanOrEqual(-0.51);
    run(m, 2.8, BASE);
    expect(Math.abs(m.offsetM - BASE)).toBeLessThan(0.1);
  });

  it('ne change pas d’avis quand la cible hésite', () => {
    const m = new LaneMotion(BASE);
    run(m, 4, OUT);
    run(m, 6, (t) => (Math.floor(t / 0.3) % 2 ? BASE : OUT), () => expect(m.offsetM).toBeGreaterThan(-0.6));
  });
});
