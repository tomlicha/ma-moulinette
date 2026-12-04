import { describe, expect, it } from 'vitest';
import { PIECES } from '../../domain/progress/wardrobe/pieces';
import { REGION } from '../core/asset-contract';

describe('pièces du vestiaire et modèles 3D', () => {
  it('ne peignent que des zones que les modèles ont', () => {
    for (const p of PIECES) for (const zone of Object.keys(p.paint)) expect(REGION, `${p.id} : ${zone}`).toHaveProperty(zone);
  });
});
