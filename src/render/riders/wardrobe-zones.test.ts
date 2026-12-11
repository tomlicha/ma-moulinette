import { describe, expect, it } from 'vitest';
import { PIECES } from '../../domain/progress/wardrobe/pieces';
import { DEFAULT_FINISH, REGION } from '../core/asset-contract';

describe('pièces du vestiaire et modèles 3D', () => {
  it('ne peignent que des zones que les modèles ont', () => {
    for (const p of PIECES) for (const zone of Object.keys(p.paint)) expect(REGION, `${p.id} : ${zone}`).toHaveProperty(zone);
  });

  it('roule mains nues tant qu’on ne porte pas de gants', () => {
    expect(DEFAULT_FINISH.glove).toEqual(DEFAULT_FINISH.skin);
  });
});
