import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fairCurve } from './fair-curve';
import type { RoadNetwork } from './network';

vi.mock('./fair-curve', async (original) => {
  const real = await original<typeof import('./fair-curve')>();
  return { ...real, fairCurve: vi.fn(real.fairCurve) };
});

/** Le Worker de l'application construit le réseau à son démarrage, que Cloudflare limite à une seconde de CPU. */
describe('lissage à la demande', () => {
  const smoothed = vi.mocked(fairCurve).mock;
  let worlds: RoadNetwork;
  let atLoad: number;

  beforeAll(async () => {
    ({ WORLDS: worlds } = await import('./courses/worlds'));
    atLoad = smoothed.calls.length;
  });

  it('au chargement, seules les routes qui mènent à un ascenseur sont lissées', () => {
    const cabins = [...worlds.edges.values()].filter((e) => e.isLift && !e.def.lift!.cable);
    expect(atLoad).toBeLessThanOrEqual(2 * cabins.length);
  });

  it('les longueurs, dont dépend l’empreinte du protocole, ne demandent aucun lissage', () => {
    const before = smoothed.calls.length;
    for (const e of worlds.edges.values()) expect(e.lengthM).toBeGreaterThan(0);
    expect(smoothed.calls.length).toBe(before);
  });

  it('une route est lissée à sa première utilisation, une seule fois', () => {
    // La dernière route : aucun ascenseur n'y mène, elle n'a donc pas encore servi.
    const edge = [...worlds.edges.values()].filter((e) => !e.isLift && !e.def.path).at(-1)!;
    const before = smoothed.calls.length;
    edge.pointAt(edge.lengthM / 2);
    expect(smoothed.calls.length).toBe(before + 1);
    edge.headingAt(10);
    edge.smoothHeadingAt(20);
    edge.pointAt(30);
    expect(smoothed.calls.length).toBe(before + 1);
  });
});
