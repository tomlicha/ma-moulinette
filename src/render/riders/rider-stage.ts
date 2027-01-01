import * as THREE from 'three/webgpu';
import type { WardrobeSport } from '../../domain/progress/wardrobe/pieces';
import { bikeBuildOf } from '../../domain/progress/wardrobe/bike-model';
import { showBikeOptions } from '../core/bike-options';
import type { Kit } from '../core/region-material';
import { createRenderer } from '../core/renderer';
import { loadHelmet } from '../core/helmet-assets';
import { preloadLogo } from './chest-logo';
import { loadPosedFigure, type PosedFigure } from './posed-figure';
import type { Figure } from '../../shared/figure';

const MAX_PIXEL_RATIO = 2;

export interface RiderStage {
  paint(kit: Kit): void;
  /** Tourne le coureur sur place ; 0 : de trois quarts. */
  turn(degrees: number): void;
  /** Prend l'autre personnage, dans la même tenue et au même angle ; le précédent reste montré le temps du chargement. */
  setFigure(figure: Figure): Promise<void>;
  dispose(): void;
}

/**
 * Le coureur entier sur son vélo (ou le coureur à pied en course), de trois quarts, sur fond transparent : le miroir du vestiaire. Rien ne bouge seul : une
 * image n'est dessinée que quand la tenue, l'angle ou la taille changent.
 */
export async function createRiderStage(canvas: HTMLCanvasElement, kit: Kit = {}, sport: WardrobeSport = 'bike', figure: Figure = 'm'): Promise<RiderStage> {
  const [{ renderer }, first] = await Promise.all([createRenderer(canvas), loadPosedFigure(sport, kit, figure)]);
  let rider = first;
  let shown = figure;
  /** Le personnage et le vélo demandés en dernier : une copie arrivée après un autre choix est jetée. */
  let wanted = `${figure}:${bikeBuildOf(kit)}`;
  let disposed = false;
  renderer.setClearColor(0xffffff, 0);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.6));
  const key = new THREE.DirectionalLight(0xfff1dc, 2.6);
  key.position.set(2.4, 2.8, 1.6);
  scene.add(key);

  // Le coureur tourne sur lui-même, la caméra et les lumières restent : son dos est aussi éclairé que sa face.
  const pivot = new THREE.Group();
  pivot.add(rider.group);
  scene.add(pivot);
  rider.group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rider.group);
  const centre = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 30);
  pivot.position.set(centre.x, 0, centre.z);
  const offset = { x: -centre.x, z: -centre.z };
  rider.group.position.x += offset.x;
  rider.group.position.z += offset.z;
  let pending = 0;

  function draw() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(MAX_PIXEL_RATIO, devicePixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Le vélo est plus long que haut, le coureur plus haut que large : la sphère qui entoure le personnage tient dans le cadre.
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

  /** Met à la place un coureur neuf (autre personnage ou autre vélo), au même angle ; l'ancien reste montré d'ici là. */
  async function swap(next: Figure, worn: Kit): Promise<void> {
    const key = `${next}:${bikeBuildOf(worn)}`;
    if (key === wanted) return;
    const previous = wanted;
    wanted = key;
    let replacement: PosedFigure;
    try {
      replacement = await loadPosedFigure(sport, worn, next);
    } catch (e) {
      if (wanted === key) wanted = previous; // le prochain choix réessaie
      throw e;
    }
    if (disposed || wanted !== key) return replacement.material.dispose();
    // Même squelette, et deux vélos de la même longueur : le cadrage reste celui du premier.
    replacement.group.position.x += offset.x;
    replacement.group.position.z += offset.z;
    pivot.remove(rider.group);
    rider.material.dispose();
    rider = replacement;
    // La tenue a pu changer pendant le chargement.
    dress(latest);
    pivot.add(rider.group);
    draw();
  }

  let latest = kit;
  function dress(next: Kit) {
    rider.material.paint(next);
    showBikeOptions(rider.group, next);
  }

  return {
    paint(next) {
      latest = next;
      dress(next);
      draw();
      // L'écusson peut arriver après ce dessin : on redessine dès qu'il est chargé.
      if (next.logo) void preloadLogo(next.logo).then(draw);
      // Un autre casque aussi ; sans lui, l'aéro reste dessiné.
      if (next.helmetModel && next.helmetModel !== 'aero') void loadHelmet(next.helmetModel).then(draw, () => {});
      void swap(shown, next).catch(() => {}); // le vélo d'avant reste montré
    },
    turn(degrees) {
      pivot.rotation.y = THREE.MathUtils.degToRad(degrees);
      // Un glissement signale plus souvent que l'écran ne s'affiche : une image au plus par rafraîchissement.
      pending ||= requestAnimationFrame(() => {
        pending = 0;
        draw();
      });
    },
    async setFigure(next) {
      if (next === shown) return;
      const previous = shown;
      shown = next;
      try {
        await swap(next, latest);
      } catch (e) {
        if (shown === next) shown = previous; // le prochain choix réessaie
        throw e;
      }
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(pending);
      observer.disconnect();
      rider.material.dispose();
      void renderer.dispose();
    },
  };
}
