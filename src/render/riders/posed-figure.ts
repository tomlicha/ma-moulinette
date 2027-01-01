import type * as THREE from 'three/webgpu';
import type { WardrobeSport } from '../../domain/progress/wardrobe/pieces';
import { bikeBuildOf } from '../../domain/progress/wardrobe/bike-model';
import { loadBike, loadRiderAssets, loadRunnerAvatar } from '../core/assets';
import { loadHelmet } from '../core/helmet-assets';
import type { Kit, RegionMaterial } from '../core/region-material';
import { preloadLogo } from './chest-logo';
import { Rider } from './rider';
import { Runner } from './runner';
import type { Figure } from '../../shared/figure';

/** Angle du pédalier : une jambe en haut, l'autre en bas, comme sur la vue de sortie. */
const CRANK = Math.PI / 2;

/** Ce que le portrait et le miroir du vestiaire dessinent : un personnage immobile, repeignable. */
export interface PosedFigure {
  group: THREE.Group;
  material: RegionMaterial;
}

/** Le cycliste sur son vélo (pédalier en position de prise), ou le coureur à pied debout, dans la tenue `kit`, en personnage `figure`. */
export async function loadPosedFigure(sport: WardrobeSport, kit?: Kit, figure: Figure = 'm'): Promise<PosedFigure> {
  // Un dessin unique : l'écusson doit être chargé avant le premier dessin.
  if (kit?.logo) await preloadLogo(kit.logo);
  if (kit?.helmetModel && kit.helmetModel !== 'aero') await loadHelmet(kit.helmetModel);
  if (sport === 'run') return new Runner(await loadRunnerAvatar(figure), kit); // debout dès sa construction
  const [assets, bike] = await Promise.all([loadRiderAssets(figure), loadBike(bikeBuildOf(kit ?? {}))]);
  const rider = new Rider({ ...assets, bike }, kit);
  rider.setCrank(CRANK);
  return rider;
}
