import { ACCESS_M, RAMP_W, type VelodromeSite } from '../course/velodrome-track';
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
  if (world.velodromes.some((v) => cobbled(v, p.x, p.z))) return 'cobbles';
  if (winter && (world.def.regions ?? []).some((r) => r.winter === true && r.edges.includes(edgeId))) return 'snowy';
  const country = world.landmarks.some((l) => l.kind === 'stretch' && l.character === 'country' && l.edge === edgeId && s >= l.from && s <= l.to);
  return country ? 'rough' : 'asphalt';
}

/** Où finit la rampe du vélodrome et où commencent ses pavés, en m depuis la ligne de mesure (`VelodromeSite.surface`). */
const COBBLES_FROM_M = 24;

/** Vrai sur les pavés de la route d'accès au vélodrome, après la rampe. */
export function cobbled(site: VelodromeSite, x: number, z: number): boolean {
  const [ax, az] = site.accessPoint(COBBLES_FROM_M);
  const [bx, bz] = site.accessPoint(ACCESS_M);
  const length = Math.hypot(bx - ax, bz - az);
  const [ux, uz] = [(bx - ax) / length, (bz - az) / length];
  const along = (x - ax) * ux + (z - az) * uz;
  const across = (x - ax) * uz - (z - az) * ux;
  return along > 0 && along <= length && Math.abs(across) < RAMP_W / 2 + 0.5;
}
