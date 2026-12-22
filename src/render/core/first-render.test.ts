import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { renderInChunks } from './first-render';

function mesh(): THREE.Mesh {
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

describe('renderInChunks', () => {
  it('dessine d\'abord une scène vide, puis un lot de maillages à chaque passe, lui seul', async () => {
    const meshes = Array.from({ length: 7 }, mesh);
    const seen: number[][] = [];
    await renderInChunks(sceneOf(...meshes), () => seen.push(meshes.flatMap((m, i) => (m.visible ? [i] : []))), now, () => true, 3);
    expect(seen).toEqual([[], [0, 1, 2], [3, 4, 5], [6]]);
  });

  it('rend la main entre deux passes, jamais avant la première ni après la dernière', async () => {
    const events: string[] = [];
    await renderInChunks(
      sceneOf(...Array.from({ length: 4 }, mesh)),
      () => events.push('rendu'),
      () => (events.push('pause'), Promise.resolve()),
      () => true,
      2,
    );
    expect(events).toEqual(['rendu', 'pause', 'rendu', 'pause', 'rendu']);
  });

  it('remet chaque maillage comme il était, y compris ceux qui étaient déjà masqués', async () => {
    const shown = mesh();
    const hidden = mesh();
    hidden.visible = false;
    await renderInChunks(sceneOf(shown, hidden), () => {}, now, () => true, 1);
    expect(shown.visible).toBe(true);
    expect(hidden.visible).toBe(false);
  });

  it('ne touche ni aux lumières ni aux groupes : seuls les objets dessinés sont masqués', async () => {
    const sun = new THREE.DirectionalLight();
    sun.castShadow = true;
    const group = new THREE.Group();
    group.add(mesh());
    const seen: boolean[][] = [];
    await renderInChunks(sceneOf(sun, group), () => seen.push([sun.visible, group.visible, sun.castShadow]), now, () => true, 1);
    expect(seen).toEqual([[true, true, true], [true, true, true]]);
  });

  it('dessine aussi les lignes, les points et les sprites, comme les maillages', async () => {
    const things = [new THREE.LineSegments(), new THREE.Points(), new THREE.Sprite(), mesh()];
    const seen: number[] = [];
    await renderInChunks(sceneOf(...things), () => seen.push(things.filter((t) => t.visible).length), now, () => true, 2);
    expect(seen).toEqual([0, 2, 2]);
  });

  it('une seule passe quand rien ne se dessine', async () => {
    const render = vi.fn();
    await renderInChunks(sceneOf(new THREE.Group()), render, now);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('s\'arrête quand la vue n\'est plus là, en laissant tout visible', async () => {
    const meshes = Array.from({ length: 6 }, mesh);
    let alive = true;
    const render = vi.fn(() => void (alive = render.mock.calls.length < 2));
    await renderInChunks(sceneOf(...meshes), render, now, () => alive, 2);
    expect(render).toHaveBeenCalledTimes(2);
    expect(meshes.every((m) => m.visible)).toBe(true);
  });

  it('remet tout comme avant, et relance l\'erreur, si un rendu échoue', async () => {
    const meshes = Array.from({ length: 3 }, mesh);
    const render = vi.fn(() => {
      if (render.mock.calls.length === 2) throw new Error('perte du GPU');
    });
    await expect(renderInChunks(sceneOf(...meshes), render, now, () => true, 1)).rejects.toThrow('perte du GPU');
    expect(meshes.every((m) => m.visible)).toBe(true);
  });
});
