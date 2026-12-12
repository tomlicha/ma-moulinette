import { describe, expect, it } from 'vitest';
import { GATE_VIEW_M, type IntervalGate } from '../../domain/workout/gate';
import type { Journey } from '../../domain/sim/journey';
import type { WorldLayout } from './world-layout';
import { IntervalGates } from './interval-gate';

// Une route droite le long de x.
const journey = { pointAt: (d: number) => ({ edgeId: 'a', x: d, y: 0, z: 0, heading: 0 }) } as unknown as Journey;
const layout = { roadY: () => 0 } as unknown as WorldLayout;
const at = (key: number, aheadM: number, finish?: boolean): IntervalGate => ({ key, zone: 'z2', aheadM, ...(finish ? { finish } : {}) });

/** Avance les fondus de `s` secondes, cycliste à `riderM`. */
const run = (g: IntervalGates, riderM: number, s = 2) => {
  for (let i = 0; i < s * 20; i++) g.update(0.05, riderM);
};
const shown = (g: IntervalGates) => g.group.children.filter((c) => c.visible).map((c) => ({ x: Math.round(c.position.x), finish: c.name === 'arrivee' }));

describe('portes sur la route', () => {
  it('en montre plusieurs à la fois, chacune à sa distance', () => {
    const g = new IntervalGates(journey, layout);
    g.set([at(1, 100), at(2, 300), at(3, 500, true)]);
    run(g, 0);
    expect(shown(g)).toEqual([{ x: 100, finish: false }, { x: 300, finish: false }, { x: 500, finish: true }]);
  });

  it('n’en fait apparaître une qu’à portée de vue, et la garde un peu au-delà', () => {
    const g = new IntervalGates(journey, layout);
    g.set([at(1, GATE_VIEW_M + 20)]);
    run(g, 0);
    expect(shown(g)).toEqual([]);
    g.set([at(1, GATE_VIEW_M - 20)]);
    run(g, 0);
    g.set([at(1, GATE_VIEW_M + 20)]);
    run(g, 0, 30);
    expect(shown(g)).toHaveLength(1);
  });

  it('efface une porte retirée devant le cycliste (séance arrêtée)', () => {
    const g = new IntervalGates(journey, layout);
    g.set([at(3, 200, true)]);
    run(g, 0);
    g.set([]);
    run(g, 0);
    expect(shown(g)).toEqual([]);
  });

  it('laisse la guirlande allumée pendant qu’on passe dessous, puis l’éteint derrière', () => {
    const g = new IntervalGates(journey, layout);
    g.set([at(3, 2, true)]);
    run(g, 0);
    g.set([]);
    run(g, 10, 3);
    expect(shown(g)).toEqual([{ x: 2, finish: true }]);
    run(g, 80);
    expect(shown(g)).toEqual([]);
  });
});
