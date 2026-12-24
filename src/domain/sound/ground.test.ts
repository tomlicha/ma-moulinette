import { describe, expect, it } from 'vitest';
import { WORLDS } from '../course/courses/worlds';
import { Journey } from '../sim/journey';
import { cobbled, groundAt } from './ground';

/** Le trajet posé sur `edgeId`, à `s` m de son départ. */
function on(edgeId: string, s: number): Journey {
  const j = new Journey(WORLDS);
  j.placeAt({ edgeId, forward: true, s }, 0);
  return j;
}
const edges = [...WORLDS.edges.values()];
const middle = (surface: string) => {
  const e = edges.find((x) => x.def.surface === surface)!;
  return on(e.id, e.lengthM / 2);
};

describe('groundAt', () => {
  it('dit la piste en béton, la route du ciel et la cabine', () => {
    expect(groundAt(middle('track'), 0, false)).toBe('concrete');
    expect(groundAt(middle('sky'), 0, false)).toBe('sky');
    expect(groundAt(middle('lift'), 10, false)).toBe('cabin');
  });

  it('Montréal est déneigée l’hiver, et en asphalte le reste de l’année', () => {
    const j = on('montreal-parc', 300);
    expect(groundAt(j, 0, true)).toBe('snowy');
    expect(groundAt(j, 0, false)).toBe('asphalt');
  });

  it('l’hiver ne touche pas une route hors des régions enneigées', () => {
    const start = new Journey(WORLDS);
    expect(groundAt(start, 0, true)).toBe('asphalt');
  });

  it('la route de campagne est plus granuleuse, dans son tronçon seulement', () => {
    const l = WORLDS.landmarks.find((x) => x.kind === 'stretch' && x.character === 'country')!;
    if (l.kind !== 'stretch') throw new Error('attendu : un tronçon');
    expect(groundAt(on(l.edge, (l.from + l.to) / 2), 0, false)).toBe('rough');
  });

  it('les pavés de l’accès au vélodrome', () => {
    const site = WORLDS.velodromes[0]!;
    expect(cobbled(site, ...site.accessPoint(60))).toBe(true);
    expect(cobbled(site, ...site.accessPoint(15))).toBe(false); // la rampe
    expect(cobbled(site, ...site.accessPoint(200))).toBe(false);
    // On y passe vraiment en roulant.
    const gate = edges.find((e) => e.def.surface === undefined && [e.from.id, e.to.id].includes(site.gateNodeId))!;
    const grounds = new Set(Array.from({ length: Math.floor(gate.lengthM) }, (_, s) => groundAt(on(gate.id, s), 0, false)));
    expect(grounds).toContain('cobbles');
  });

  it('une distance négative (avant le départ) compte comme le départ', () => {
    expect(groundAt(new Journey(WORLDS), -5, false)).toBe('asphalt');
  });
});
