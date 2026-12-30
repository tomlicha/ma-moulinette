/**
 * Les coques des autres modèles de casque : un fichier par modèle, chargé seulement quand quelqu'un le porte, partagé
 * par tous. Pour un coureur vu de loin, la même en bien moins de triangles.
 */
import type * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import chronoUrl from '../../assets/helmet-chrono.glb?url';
import climbUrl from '../../assets/helmet-climb.glb?url';
import leatherUrl from '../../assets/helmet-leather.glb?url';
import retroUrl from '../../assets/helmet-retro.glb?url';
import screenUrl from '../../assets/helmet-screen.glb?url';
import tt89Url from '../../assets/helmet-tt89.glb?url';
import type { OtherHelmet } from '../../domain/progress/wardrobe/helmet-model';

const URLS: Record<OtherHelmet, string> = { climb: climbUrl, chrono: chronoUrl, screen: screenUrl, leather: leatherUrl, retro: retroUrl, tt89: tt89Url };

type Key = `${OtherHelmet}${'' | ':light'}`;
const ready = new Map<Key, THREE.Mesh>();
const loading = new Map<Key, Promise<THREE.Mesh>>();

/** La coque, si elle est déjà là. */
export const readyHelmet = (model: OtherHelmet, light = false): THREE.Mesh | undefined => ready.get(light ? `${model}:light` : model);

async function read(model: OtherHelmet, light: boolean): Promise<THREE.Mesh> {
  if (light) {
    const [full, { lightGeometry }] = await Promise.all([loadHelmet(model), import('../riders/light-assets')]);
    const mesh = full.clone();
    mesh.geometry = await lightGeometry(full.geometry);
    return mesh;
  }
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(URLS[model]);
  let found: THREE.Mesh | undefined;
  (gltf.scene as unknown as THREE.Group).traverse((o) => void ((o as THREE.Mesh).isMesh && (found = o as THREE.Mesh)));
  if (!found) throw new Error(`casque ${model} : modèle vide`);
  return found;
}

/** Charge la coque `model` (une fois). Un échec n'est pas gardé : l'appel suivant réessaie. */
export function loadHelmet(model: OtherHelmet, light = false): Promise<THREE.Mesh> {
  const key: Key = light ? `${model}:light` : model;
  let p = loading.get(key);
  if (!p) {
    p = read(model, light).then((mesh) => {
      ready.set(key, mesh);
      return mesh;
    });
    loading.set(key, p);
    p.catch(() => loading.delete(key));
  }
  return p;
}
