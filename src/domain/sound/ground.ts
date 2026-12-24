import type { Journey } from '../sim/journey';

/**
 * Ce qu'on a sous le pneu, pour le son (docs/superpowers/specs/2026-12-24-environnement-sonore-design.md) :
 * `asphalt` la route ordinaire, `rough` la route de campagne, `concrete` la piste du vélodrome, `cobbles` ses pavés
 * d'accès, `snowy` une route déneigée l'hiver, `sky` la Route arc-en-ciel, `cabin` un ascenseur ou un téléphérique.
 */
export type Ground = 'asphalt' | 'rough' | 'concrete' | 'cobbles' | 'snowy' | 'sky' | 'cabin';

/** Le sol sous le cycliste à `distanceM` du trajet. `winter` : la saison d'hiver est à l'image. */
export function groundAt(journey: Journey, distanceM: number, winter: boolean): Ground {
  const d = Math.max(0, distanceM);
  if (journey.liftAt(d)) return 'cabin';
  const { edgeId, s } = journey.locate(d);
  const { world } = journey;
  const surface = world.edges.get(edgeId)?.def.surface;
  if (surface === 'track') return 'concrete';
  if (surface === 'sky') return 'sky';
  const p = journey.pointAt(d);
  if (world.velodromes.some((v) => v.cobbled(p.x, p.z))) return 'cobbles';
  if (winter && (world.def.regions ?? []).some((r) => r.winter === true && r.edges.includes(edgeId))) return 'snowy';
  const country = world.landmarks.some((l) => l.kind === 'stretch' && l.character === 'country' && l.edge === edgeId && s >= l.from && s <= l.to);
  return country ? 'rough' : 'asphalt';
}
