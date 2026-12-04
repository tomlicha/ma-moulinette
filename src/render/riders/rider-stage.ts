import * as THREE from 'three/webgpu';
import { loadRiderAssets } from '../core/assets';
import type { Kit } from '../core/region-material';
import { createRenderer } from '../core/renderer';
import { Rider } from './rider';

/** Angle du pédalier : une jambe en haut, l'autre en bas, comme sur le portrait. */
const CRANK = Math.PI / 2;
const MAX_PIXEL_RATIO = 2;

export interface RiderStage {
  paint(kit: Kit): void;
  dispose(): void;
}

/**
 * Le coureur entier sur son vélo, de trois quarts, sur fond transparent : le miroir du vestiaire. Rien ne bouge : une
 * image n'est dessinée que quand la tenue ou la taille changent.
 */
export async function createRiderStage(canvas: HTMLCanvasElement, kit: Kit = {}): Promise<RiderStage> {
  const [{ renderer }, assets] = await Promise.all([createRenderer(canvas), loadRiderAssets()]);
  renderer.setClearColor(0xffffff, 0);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.6));
  const key = new THREE.DirectionalLight(0xfff1dc, 2.6);
  key.position.set(2.4, 2.8, 1.6);
  scene.add(key);

  const rider = dressed(kit);
  const box = new THREE.Box3().setFromObject(rider.group);
  const centre = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 30);

  function dressed(next: Kit): Rider {
    const r = new Rider(assets, next);
    r.setCrank(CRANK);
    scene.add(r.group);
    r.group.updateMatrixWorld(true);
    return r;
  }

  function draw() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(MAX_PIXEL_RATIO, devicePixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Le vélo est plus long que haut : en largeur comme en hauteur, la sphère qui l'entoure tient dans le cadre.
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const distance = (radius * 0.88) / (half * Math.min(1, camera.aspect));
    camera.position.copy(centre).addScaledVector(new THREE.Vector3(1, 0.22, 0.42).normalize(), distance);
    camera.lookAt(centre);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }

  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  draw();

  return {
    paint(next) {
      rider.material.paint(next);
      draw();
    },
    dispose() {
      observer.disconnect();
      rider.material.dispose();
      void renderer.dispose();
    },
  };
}
