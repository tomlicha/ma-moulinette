import type * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// Importés par leur adresse : Vite les publie sous un nom à empreinte (assets/bike-<hash>.glb), mis en cache sans limite.
import bikeUrl from '../../assets/bike.glb?url';
import avatarUrl from '../../assets/avatar.glb?url';
import runnerUrl from '../../assets/runner.glb?url';
import garageUrl from '../../assets/garage.glb?url';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

/** Modèles partagés par tous les coureurs ; chaque coureur en clone la scène. */
export interface RiderAssets {
  bike: THREE.Group;
  avatar: THREE.Group;
}

async function load(url: string): Promise<THREE.Group> {
  const gltf = await loader.loadAsync(url);
  return gltf.scene as unknown as THREE.Group;
}

let cache: Promise<RiderAssets> | undefined;

export function loadRiderAssets(): Promise<RiderAssets> {
  cache ??= Promise.all([load(bikeUrl), load(avatarUrl)]).then(([bike, avatar]) => ({ bike, avatar }));
  return cache;
}

let runnerCache: Promise<THREE.Group> | undefined;

/**
 * L'avatar du coureur à pied (`runner.glb` : lié debout, casquette, chaussures de course), chargé à la première course.
 * Un échec n'est pas gardé : la course suivante réessaie.
 */
export function loadRunnerAvatar(): Promise<THREE.Group> {
  runnerCache ??= load(runnerUrl).catch((e: unknown) => {
    runnerCache = undefined;
    throw e;
  });
  return runnerCache;
}

/**
 * Les modèles du garage de l'accueil : le personnage (`garage.glb`, le cycliste lié debout), le vélo et le cycliste des
 * amis. Rien n'est gardé ici : le garage les détruit en entier pendant la sortie, sans toucher aux modèles de celle-ci.
 */
export async function loadGarageAssets(): Promise<{ avatar: THREE.Group; riders: RiderAssets }> {
  const [avatar, bike, rider] = await Promise.all([load(garageUrl), load(bikeUrl), load(avatarUrl)]);
  return { avatar, riders: { bike, avatar: rider } };
}
