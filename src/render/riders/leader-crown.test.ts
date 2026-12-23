import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { crownSize, LeaderCrown } from './leader-crown';

// Node n'a pas de canevas : les tests donnent leur propre texture.
const crownWith = () => new LeaderCrown(new THREE.Texture());

describe('crownSize', () => {
  it('garde sa taille de près, grandit avec la distance, jusqu’à une borne', () => {
    expect(crownSize(2).side).toBeCloseTo(0.72);
    expect(crownSize(40).side).toBeCloseTo(3.6);
    expect(crownSize(500).side).toBeCloseTo(5.04);
  });
});

describe('LeaderCrown', () => {
  it('se pose au-dessus de la tête et donne son sommet', () => {
    const crown = crownWith();
    const top = crown.update(0, new THREE.Vector3(10, 1.5, 0), new THREE.Vector3(2, 1.5, 0))!;
    expect(crown.object.visible).toBe(true);
    expect(crown.object.position.y).toBeCloseTo(1.5 + crownSize(8).lift);
    expect(top).toBeCloseTo(crown.object.position.y + 0.42 * 0.72);
  });

  it('disparaît sans tête à coiffer', () => {
    const crown = crownWith();
    expect(crown.update(0, undefined, new THREE.Vector3())).toBeUndefined();
    expect(crown.object.visible).toBe(false);
  });
});
