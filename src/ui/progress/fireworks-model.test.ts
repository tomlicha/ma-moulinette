import { describe, expect, it } from 'vitest';
import { Fireworks } from './fireworks-model';

const make = () => new Fireworks({ width: 800, height: 400, bursts: 4, confetti: 60, random: () => 0.5 });

describe('le feu d’artifice', () => {
  it('allume des gerbes et lâche des confettis', () => {
    const sparks = make().step(0.1);
    expect(sparks.some((s) => s.kind === 'spark')).toBe(true);
    expect(sparks.filter((s) => s.kind === 'confetti')).toHaveLength(60);
  });

  it('ne dessine jamais plus que prévu', () => {
    const fireworks = make();
    for (let i = 0; i < 60; i++) expect(fireworks.step(0.1).length).toBeLessThanOrEqual(4 * 60 + 60);
  });

  it('s’éteint avant la fin de la fête', () => {
    const fireworks = make();
    fireworks.step(0.1);
    expect(fireworks.done).toBe(false);
    for (let i = 0; i < 59; i++) fireworks.step(0.1);
    expect(fireworks.done).toBe(true);
    expect(fireworks.step(0.1)).toHaveLength(0);
  });
});
