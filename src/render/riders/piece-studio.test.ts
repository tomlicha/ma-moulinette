import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { REGION } from '../core/asset-contract';
import { framingOf } from './piece-framing';
import { isolate, uncut } from './piece-studio';
import type { PosedFigure } from './posed-figure';

/** Un triangle de la zone `region`, à l'abscisse `x`. */
function triangle(region: number, x: number) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([x, 0, 0, x + 0.1, 0, 0, x, 0.1, 0], 3));
  g.setAttribute('_region', new THREE.Float32BufferAttribute([region, region, region], 1));
  return g;
}

describe('photo d’une pièce : ce qui est gardé', () => {
  it('une pièce portée par un os ignore le vélo, qui n’a pas de squelette', () => {
    const material = new THREE.MeshStandardMaterial();
    const geometry = triangle(REGION.shoe, 0);
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(12), 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
    const foot = new THREE.Bone();
    foot.name = 'foot_r';
    const shoe = new THREE.SkinnedMesh(geometry, material as never);
    shoe.add(foot);
    shoe.bind(new THREE.Skeleton([foot]));
    // Une pièce du vélo, à la même zone que les accents de la chaussure, à 3 m de là.
    const bike = new THREE.Mesh(triangle(REGION.carbon, 3), material);
    const group = new THREE.Group();
    group.add(shoe, bike);

    const sphere = isolate({ group, material } as unknown as PosedFigure, [...new Array(64).keys()].map(() => 1), framingOf('shoe', 'bike'));
    expect(sphere.radius).toBeLessThan(0.2);
    expect(bike.geometry.getIndex()!.count).toBe(0);
  });

  it('un nœud que le modèle n’a pas (un bidon, sur le vélo de route) : rien à photographier, pas le vélo entier', () => {
    const material = new THREE.MeshStandardMaterial();
    const bike = new THREE.Mesh(triangle(REGION.carbon, 0), material);
    const group = new THREE.Group();
    group.add(bike);
    const shown = [...new Array(64).keys()].map(() => 1);
    expect(() => isolate({ group, material } as unknown as PosedFigure, shown, framingOf('frontbottle', 'bike'))).toThrow();
  });
});

describe('photo d’une pièce : la découpe ne reste pas', () => {
  it('rend le maillage entier avant la photo suivante, dont les dessins se posent d’après lui', () => {
    const material = new THREE.MeshStandardMaterial();
    const geometry = triangle(REGION.carbon, 0);
    const bike = new THREE.Mesh(geometry, material);
    const group = new THREE.Group();
    group.add(bike);
    const posed = { group, material } as unknown as PosedFigure;
    isolate(posed, [...new Array(64).keys()].map(() => 1), framingOf('frame', 'bike'));
    expect(bike.geometry).not.toBe(geometry);
    uncut(posed);
    expect(bike.geometry).toBe(geometry);
  });
});
