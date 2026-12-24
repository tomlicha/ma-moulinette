import type * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// Importés par leur adresse : Vite les publie sous un nom à empreinte (assets/bike-<hash>.glb), mis en cache sans limite.
import bikeUrl from '../../assets/bike.glb?url';
import triBikeUrl from '../../assets/bike-tri.glb?url';
import avatarUrl from '../../assets/avatar.glb?url';
import runnerUrl from '../../assets/runner.glb?url';
import shoesUrl from '../../assets/shoes.glb?url';
import garageUrl from '../../assets/garage.glb?url';
import avatarFUrl from '../../assets/avatar-f.glb?url';
import runnerFUrl from '../../assets/runner-f.glb?url';
import garageFUrl from '../../assets/garage-f.glb?url';
import type { Figure } from '../../shared/figure';
import type { BikeModel } from '../../domain/progress/wardrobe/bike-model';
import { showBikeOptions } from './bike-options';

const BIKE_URLS: Record<BikeModel, string> = { road: bikeUrl, tri: triBikeUrl };

/** Les trois modèles de chaque personnage : à vélo, en course, debout au garage. */
const URLS: Record<Figure, { avatar: string; runner: string; garage: string }> = {
  m: { avatar: avatarUrl, runner: runnerUrl, garage: garageUrl },
  f: { avatar: avatarFUrl, runner: runnerFUrl, garage: garageFUrl },
};

/** L'adresse du personnage du garage, pour le précharger avant three.js (garage-preload.ts). */
export const garageModelUrl = (figure: Figure) => URLS[figure].garage;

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

/** Un vélo tel qu'on le monte sans rien choisir : les options du modèle restent cachées (`showBikeOptions`). */
async function loadBikeModel(model: BikeModel): Promise<THREE.Group> {
  const bike = await load(BIKE_URLS[model]);
  showBikeOptions(bike, {});
  return bike;
}

const bikeCache = new Map<BikeModel, Promise<THREE.Group>>();
const riderCache = new Map<Figure, Promise<RiderAssets>>();

/**
 * Le vélo du modèle `model`, partagé par tous (les tables de pose sont indexées par lui). Celui de triathlon n'est
 * chargé que lorsqu'on le porte. Un échec n'est pas gardé : l'appel suivant réessaie.
 */
export function loadBike(model: BikeModel = 'road'): Promise<THREE.Group> {
  let p = bikeCache.get(model);
  if (!p) {
    p = loadBikeModel(model);
    bikeCache.set(model, p);
    p.catch(() => bikeCache.delete(model));
  }
  return p;
}

/**
 * Le vélo et le cycliste du personnage `figure`. Les deux personnages partagent le même vélo (même objet) : les tables
 * de pose, indexées par lui, servent aux deux. Un échec n'est pas gardé : l'appel suivant réessaie.
 */
export function loadRiderAssets(figure: Figure = 'm'): Promise<RiderAssets> {
  let p = riderCache.get(figure);
  if (!p) {
    p = Promise.all([loadBike(), load(URLS[figure].avatar)]).then(([bike, avatar]) => ({ bike, avatar }));
    riderCache.set(figure, p);
    p.catch(() => riderCache.delete(figure));
  }
  return p;
}

const runnerCache = new Map<Figure, Promise<THREE.Group>>();

/**
 * L'avatar du coureur à pied (`runner.glb` : lié debout, casquette, chaussures de course), chargé à la première course.
 * Un échec n'est pas gardé : la course suivante réessaie.
 */
export function loadRunnerAvatar(figure: Figure = 'm'): Promise<THREE.Group> {
  let p = runnerCache.get(figure);
  if (!p) {
    p = load(URLS[figure].runner);
    runnerCache.set(figure, p);
    p.catch(() => runnerCache.delete(figure));
  }
  return p;
}

/**
 * Les modèles du garage de l'accueil qu'il faut avant sa première image : le personnage (`garage.glb`, le cycliste lié
 * debout), le vélo et la paire de chaussures de course. Rien n'est gardé ici : le garage les détruit en entier pendant la sortie, sans toucher aux modèles
 * de celle-ci.
 */
export async function loadGarageAssets(figure: Figure = 'm'): Promise<{ avatar: THREE.Group; bike: THREE.Group; shoes: THREE.Group }> {
  const [avatar, bike, shoes] = await Promise.all([load(URLS[figure].garage), loadBikeModel('road'), load(shoesUrl)]);
  return { avatar, bike, shoes };
}

/** Le vélo `model` à soi, pour le garage qui le détruit avec lui : sans toucher à celui de la sortie (`loadBike`). */
export function loadGarageBike(model: BikeModel): Promise<THREE.Group> {
  return loadBikeModel(model);
}

/**
 * Le coureur à pied du garage, en mode course : une copie à lui, détruite avec le garage sans toucher à celle de la route
 * (`loadRunnerAvatar`, gardée).
 */
export function loadGarageRunnerAvatar(figure: Figure = 'm'): Promise<THREE.Group> {
  return load(URLS[figure].runner);
}

/** Le personnage debout du garage, seul : pour changer de personnage dans un garage déjà construit. */
export function loadGarageAvatar(figure: Figure): Promise<THREE.Group> {
  return load(URLS[figure].garage);
}

/** Le cycliste des amis, derrière la porte : demandé après la première image, il ne la retarde pas. */
export function loadGarageFriendAvatar(): Promise<THREE.Group> {
  return load(avatarUrl);
}
