import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { renderWithSingleMatrixPass } from './single-matrix-pass';

/** Comme `Renderer.render` de three.js : chaque passe met la scène à jour si elle le demande ; les ombres rappellent `render`. */
function fakeRenderer(onView?: (scene: THREE.Scene) => void) {
  const renderer = {
    passes: 0,
    render(scene: THREE.Scene, camera: THREE.Camera) {
      if (scene.matrixWorldAutoUpdate === true) scene.updateMatrixWorld();
      if (++renderer.passes === 1) {
        onView?.(scene);
        renderer.render(scene, camera); // première cascade d'ombre
        renderer.render(scene, camera); // seconde
      }
    },
  };
  return renderer;
}

function movedScene() {
  const scene = new THREE.Scene();
  const parent = new THREE.Group();
  const child = new THREE.Object3D();
  parent.add(child);
  scene.add(parent);
  parent.position.set(3, 0, 0);
  child.position.set(0, 2, 0);
  return { scene, child };
}

const camera = new THREE.PerspectiveCamera();

describe('renderWithSingleMatrixPass', () => {
  it('met la scène à jour une seule fois pour la vue et les deux passes d’ombre, avant de dessiner', () => {
    const { scene, child } = movedScene();
    const update = vi.spyOn(scene, 'updateMatrixWorld');
    let seen: number[] = [];
    const renderer = fakeRenderer(() => (seen = new THREE.Vector3().setFromMatrixPosition(child.matrixWorld).toArray()));
    renderWithSingleMatrixPass(renderer, scene, camera);
    expect(renderer.passes).toBe(3);
    expect(update).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([3, 2, 0]);
  });

  it('suit ce qui bouge d’une image à la suivante', () => {
    const { scene, child } = movedScene();
    renderWithSingleMatrixPass(fakeRenderer(), scene, camera);
    child.position.y = 5;
    renderWithSingleMatrixPass(fakeRenderer(), scene, camera);
    expect(new THREE.Vector3().setFromMatrixPosition(child.matrixWorld).y).toBe(5);
  });

  it('rend son réglage à la scène, même si le rendu échoue', () => {
    const { scene } = movedScene();
    const failing = {
      render() {
        throw new Error('GPU perdu');
      },
    };
    expect(() => renderWithSingleMatrixPass(failing, scene, camera)).toThrow('GPU perdu');
    expect(scene.matrixWorldAutoUpdate).toBe(true);
  });
});
