import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { renderShadowsInChunks } from './shadow-warm';

function caster(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicNodeMaterial());
  m.castShadow = true;
  return m;
}

function sceneOf(...objects: THREE.Object3D[]) {
  const scene = new THREE.Scene();
  scene.add(...objects);
  return scene;
}

const now = () => Promise.resolve();

describe('renderShadowsInChunks', () => {
  it('dessine d’abord sans aucune ombre portée, puis en ajoute un lot à chaque passe, jusqu’à tout le monde', async () => {
    const meshes = Array.from({ length: 7 }, caster);
    const scene = sceneOf(...meshes);
    const seen: number[] = [];
    await renderShadowsInChunks(scene, () => seen.push(meshes.filter((m) => m.castShadow).length), now, () => true, 3);
    expect(seen).toEqual([0, 3, 6, 7]);
  });

  it('rend la main entre deux passes, jamais avant la première ni après la dernière', async () => {
    const scene = sceneOf(...Array.from({ length: 4 }, caster));
    const events: string[] = [];
    await renderShadowsInChunks(
      scene,
      () => events.push('rendu'),
      () => (events.push('pause'), Promise.resolve()),
      () => true,
      2,
    );
    expect(events).toEqual(['rendu', 'pause', 'rendu', 'pause', 'rendu']);
  });

  it('remet chaque maillage comme il était : ceux qui projettent, et ceux qui ne projettent pas', async () => {
    const a = caster();
    const plain = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicNodeMaterial());
    await renderShadowsInChunks(sceneOf(a, plain), () => {}, now, () => true, 1);
    expect(a.castShadow).toBe(true);
    expect(plain.castShadow).toBe(false);
  });

  it('ne touche pas aux lumières : changer l’ombre du soleil referait tous les programmes', async () => {
    const sun = new THREE.DirectionalLight();
    sun.castShadow = true;
    const seen: boolean[] = [];
    await renderShadowsInChunks(sceneOf(sun, caster()), () => seen.push(sun.castShadow), now, () => true, 1);
    expect(seen).toEqual([true, true]);
  });

  it('une seule passe quand rien ne projette d’ombre', async () => {
    const render = vi.fn();
    await renderShadowsInChunks(sceneOf(new THREE.Mesh()), render, now);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('s’arrête quand la vue n’est plus là, en laissant tout comme avant', async () => {
    const meshes = Array.from({ length: 6 }, caster);
    let alive = true;
    const render = vi.fn(() => void (alive = render.mock.calls.length < 2));
    await renderShadowsInChunks(sceneOf(...meshes), render, now, () => alive, 2);
    expect(render).toHaveBeenCalledTimes(2);
    expect(meshes.every((m) => m.castShadow)).toBe(true);
  });

  it('remet tout comme avant, et relance l’erreur, si un rendu échoue', async () => {
    const meshes = Array.from({ length: 3 }, caster);
    const render = vi.fn(() => {
      if (render.mock.calls.length === 2) throw new Error('perte du GPU');
    });
    await expect(renderShadowsInChunks(sceneOf(...meshes), render, now, () => true, 1)).rejects.toThrow('perte du GPU');
    expect(meshes.every((m) => m.castShadow)).toBe(true);
  });

  it('laisse de côté un maillage masqué : il n’est pas dessiné, rien à préparer', async () => {
    const hidden = caster();
    hidden.visible = false;
    const seen: boolean[] = [];
    await renderShadowsInChunks(sceneOf(hidden, caster()), () => seen.push(hidden.castShadow), now, () => true, 1);
    expect(seen).toEqual([true, true]);
  });
});
