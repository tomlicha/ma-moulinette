import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { LATENT_LOT } from '../core/precompile';
import { NearbyInstances } from './nearby-instances';

/** Trois instances en x = 0, 100 et 1 000, de couleurs distinctes. */
function lot(): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicNodeMaterial(), 3);
  [0, 100, 1000].forEach((x, i) => {
    mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, 0));
    mesh.setColorAt(i, new THREE.Color([0xff0000, 0x00ff00, 0x0000ff][i]!));
  });
  return mesh;
}
const at = (mesh: THREE.InstancedMesh, i: number) => {
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  mesh.getMatrixAt(i, m);
  mesh.getColorAt(i, c);
  return [m.elements[12], c.getHex()];
};

describe('les détails dessinés autour du cycliste', () => {
  it('cache un lot vide, marqué latent pour qu’il soit préparé plus tard, et le remontre dès qu’une instance est à portée', () => {
    const mesh = lot();
    const near = new NearbyInstances([mesh], 50);
    expect(mesh.userData[LATENT_LOT]).toBe(true);
    near.update(5000, 5000);
    expect(mesh.count).toBe(0);
    expect(mesh.visible).toBe(false);
    near.update(0, 0);
    expect(mesh.count).toBe(1);
    expect(mesh.visible).toBe(true);
  });

  it('ne garde que les instances à portée, avec leur couleur, et ne perd rien', () => {
    const mesh = lot();
    const near = new NearbyInstances([mesh], 220);
    near.update(0, 0);
    expect(mesh.count).toBe(2);
    near.update(1000, 0);
    expect(mesh.count).toBe(1);
    expect(at(mesh, 0)).toEqual([1000, 0x0000ff]);
    near.update(0, 0);
    expect(mesh.count).toBe(2);
    expect(at(mesh, 1)).toEqual([100, 0x00ff00]);
  });

  it('ne recalcule qu’après un déplacement de 20 m', () => {
    const mesh = lot();
    const near = new NearbyInstances([mesh], 220);
    near.update(0, 0);
    const version = mesh.instanceMatrix.version;
    near.update(5, 0);
    expect(mesh.instanceMatrix.version).toBe(version);
    near.update(25, 0);
    expect(mesh.instanceMatrix.version).toBeGreaterThan(version);
  });
});
