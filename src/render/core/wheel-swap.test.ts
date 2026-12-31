import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { BIKE_NODE } from './asset-contract';
import { withWheels } from './wheel-swap';

const node = (name: string, mark: string) => Object.assign(new THREE.Object3D(), { name, userData: { mark } });
const set = (mark: string, ...extra: string[]) => new THREE.Group().add(node(BIKE_NODE.frontWheel, mark), node(BIKE_NODE.rearWheel, mark), ...extra.map((n) => node(n, mark)));
const marks = (bike: THREE.Group) => [BIKE_NODE.frontWheel, BIKE_NODE.rearWheel, 'frame'].map((n) => bike.getObjectByName(n)!.userData.mark);

describe('roues d’une autre monture', () => {
  it('une copie du vélo avec les roues du jeu de roues ; la source et le jeu restent intacts', () => {
    const bike = set('origine', 'frame');
    const wheels = set('profondes');
    const built = withWheels(bike, wheels);
    expect(marks(built)).toEqual(['profondes', 'profondes', 'origine']);
    expect(built.children).toHaveLength(3);
    expect(marks(bike)).toEqual(['origine', 'origine', 'origine']);
    expect(wheels.children).toHaveLength(2);
  });

  it('refuse un jeu de roues incomplet', () => {
    expect(() => withWheels(set('origine', 'frame'), new THREE.Group())).toThrow(BIKE_NODE.frontWheel);
  });
});
