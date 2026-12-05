import * as THREE from 'three/webgpu';
import { color } from 'three/tsl';
import { describe, expect, it, vi } from 'vitest';
import { compileRest, compileUnseen, programSamples, type Compiler } from './precompile';

const origin = new THREE.Vector3();

/** Un panneau à `x` mètres, avec son image à lui. */
function sign(x: number, material: THREE.Material = new THREE.MeshBasicNodeMaterial({ map: new THREE.Texture() })) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), material);
  m.position.x = x;
  m.updateMatrixWorld();
  return m;
}

function sceneOf(...objects: THREE.Object3D[]) {
  const scene = new THREE.Scene();
  scene.add(...objects);
  scene.updateMatrixWorld();
  return scene;
}

describe('programSamples', () => {
  it('ne garde qu’un des panneaux qui ne diffèrent que par leur image : le plus proche', () => {
    const near = sign(100);
    expect(programSamples(sceneOf(sign(900), near, sign(400)), origin)).toEqual([near]);
  });

  it('distingue ce qui change le programme : un réglage du matériau, une image en plus, un lot d’instances', () => {
    const plain = sign(1);
    const twoSided = sign(2, new THREE.MeshBasicNodeMaterial({ map: new THREE.Texture(), side: THREE.DoubleSide }));
    const bare = sign(3, new THREE.MeshBasicNodeMaterial());
    const lot = new THREE.InstancedMesh(plain.geometry, plain.material, 2);
    lot.setMatrixAt(0, new THREE.Matrix4().makeTranslation(4, 0, 0));
    lot.setMatrixAt(1, new THREE.Matrix4().makeTranslation(5, 0, 0));
    expect(programSamples(sceneOf(plain, twoSided, bare, lot), origin)).toHaveLength(4);
  });

  it('prépare chaque matériau à nœuds, dont le programme lui est propre', () => {
    const node = () => {
      const m = new THREE.MeshStandardNodeMaterial();
      m.colorNode = color(0xff0000) as unknown as NonNullable<THREE.MeshStandardNodeMaterial['colorNode']>;
      return sign(1, m);
    };
    expect(programSamples(sceneOf(node(), node()), origin)).toHaveLength(2);
  });

  it('commence par le plus proche, même masqué', () => {
    const far = sign(500, new THREE.MeshBasicNodeMaterial());
    const near = sign(50);
    near.visible = false;
    expect(programSamples(sceneOf(far, near), origin)).toEqual([near, far]);
  });
});

describe('compileUnseen', () => {
  it('rend l’objet et ses parents visibles et dans le champ le temps de l’appel, puis les remet comme avant', () => {
    const mesh = sign(1);
    mesh.visible = false;
    const group = new THREE.Group();
    group.visible = false;
    group.add(mesh);
    const scene = sceneOf(group);
    let seen: boolean[] = [];
    const renderer: Compiler = {
      compileAsync: () => {
        seen = [mesh.visible, group.visible, mesh.frustumCulled];
        return new Promise(() => {}); // encore en cours : tout doit déjà être remis
      },
    };
    void compileUnseen(renderer, mesh, new THREE.PerspectiveCamera(), scene);
    expect(seen).toEqual([true, true, false]);
    expect([mesh.visible, group.visible, mesh.frustumCulled]).toEqual([false, false, true]);
  });
});

describe('compileRest', () => {
  const scene = sceneOf(sign(1), sign(2, new THREE.MeshBasicNodeMaterial()), sign(3, new THREE.MeshStandardNodeMaterial()));
  const camera = new THREE.PerspectiveCamera();
  const now = () => Promise.resolve();

  it('prépare chaque programme, et passe au suivant quand l’un échoue', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const compileAsync = vi.fn().mockRejectedValueOnce(new Error('refusé')).mockResolvedValue(undefined);
    await compileRest({ compileAsync }, scene, camera, () => true, now);
    expect(compileAsync).toHaveBeenCalledTimes(3);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('s’arrête dès que la vue n’est plus là', async () => {
    const compileAsync = vi.fn().mockResolvedValue(undefined);
    let left = 1;
    await compileRest({ compileAsync }, scene, camera, () => left-- > 0, now);
    expect(compileAsync).toHaveBeenCalledOnce();
  });
});
