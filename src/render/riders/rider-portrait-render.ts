import * as THREE from 'three/webgpu';
import { releasable } from '../core/release';
import { createRenderer } from '../core/renderer';
import type { WardrobeSport } from '../../domain/progress/wardrobe/pieces';
import { loadPosedFigure } from './posed-figure';
import type { Kit } from '../core/region-material';
import type { Figure } from '../../shared/figure';

/** Fond du médaillon (identique à celui de `.rider-avatar` dans home.css), pour qu'on ne voie pas de raccord pendant le chargement. */
const BACKDROP = 0xe2e4e7;

/**
 * Rend le portrait du coureur d'après les modèles 3D réels (`avatar.glb`, `bike.glb`, ou `runner.glb` en course à pied) avec
 * les mêmes classes `Rider` et `Runner` que la vue de sortie, et le rend en PNG. Coûteux (un moteur de rendu complet, créé puis libéré) : `rider-portrait.ts` ne
 * l'appelle que si le navigateur n'a pas déjà gardé l'image de cette version.
 */
export async function renderRiderPortrait(size: number, kit?: Kit, sport: WardrobeSport = 'bike', figure: Figure = 'm'): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const [{ renderer }, rider] = await Promise.all([createRenderer(canvas), loadPosedFigure(sport, kit, figure)]);
  const release = releasable(renderer);
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(size, size, false);
    renderer.setClearColor(BACKDROP, 1);

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.6));
    const key = new THREE.DirectionalLight(0xfff1dc, 2.6);
    key.position.set(1.6, 2.4, 2.2);
    scene.add(key);

    scene.add(rider.group);
    rider.group.updateMatrixWorld(true);

    // Cadrage sur la tête et les épaules, à partir de la position réelle de la tête dans la pose.
    const head = new THREE.Vector3();
    rider.group.getObjectByName('head')?.getWorldPosition(head);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
    camera.position.set(head.x + 0.45, head.y + 0.1, head.z + 1.15);
    camera.lookAt(head.x, head.y - 0.07, head.z);

    // Matières compilées d'avance : sinon la copie du canevas, plus bas, attend le GPU et fige la page des secondes.
    await renderer.compileAsync(scene, camera);
    renderer.render(scene, camera);
    // Copie immédiate : le contenu d'un canevas WebGPU n'est garanti qu'avant la fin de la tâche en cours.
    const copy = document.createElement('canvas');
    copy.width = copy.height = size;
    copy.getContext('2d')!.drawImage(canvas, 0, 0);
    const blob = await new Promise<Blob | null>((ok) => copy.toBlob(ok, 'image/png'));
    if (!blob) throw new Error('portrait du coureur : encodage impossible');
    return blob;
  } finally {
    release();
  }
}
