import type * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// Importés par leur adresse : Vite les publie sous un nom à empreinte (assets/bike-<hash>.glb), mis en cache sans limite.
import bikeUrl from '../../assets/bike.glb?url';
import triBikeUrl from '../../assets/bike-tri.glb?url';
import classicBikeUrl from '../../assets/bike-classic.glb?url';
import deepWheelsUrl from '../../assets/wheels-deep.glb?url';
import avatarUrl from '../../assets/avatar.glb?url';
import runnerUrl from '../../assets/runner.glb?url';
import shoesUrl from '../../assets/shoes.glb?url';
import garageUrl from '../../assets/garage.glb?url';
import avatarFUrl from '../../assets/avatar-f.glb?url';
import runnerFUrl from '../../assets/runner-f.glb?url';
import garageFUrl from '../../assets/garage-f.glb?url';
import type { Figure } from '../../shared/figure';
import { partsOfBuild, type BikeBuild, type BikeModel, type WheelModel } from '../../domain/progress/wardrobe/bike-model';
import { showBikeOptions } from './bike-options';
import { withWheels } from './wheel-swap';

const BIKE_URLS: Record<BikeModel, string> = { road: bikeUrl, tri: triBikeUrl, classic: classicBikeUrl };
const WHEEL_URLS: Record<WheelModel, string> = { deep: deepWheelsUrl };

/** Les trois modèles de chaque personnage : à vélo, en course, debout au garage. */
const URLS: Record<Figure, { avatar: string; runner: string; garage: string }> = {
  m: { avatar: avatarUrl, runner: runnerUrl, garage: garageUrl },
  f: { avatar: avatarFUrl, runner: runnerFUrl, garage: garageFUrl },
};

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
async function loadBikeBuild(build: BikeBuild): Promise<THREE.Group> {
  const { bike: model, wheels } = partsOfBuild(build);
  const [source, set] = await Promise.all([load(BIKE_URLS[model]), wheels ? load(WHEEL_URLS[wheels]) : undefined]);
  const bike = set ? withWheels(source, set) : source;
  showBikeOptions(bike, {});
  return bike;
}

const bikeCache = new Map<BikeBuild, Promise<THREE.Group>>();
const riderCache = new Map<Figure, Promise<RiderAssets>>();

/**
 * La monture `build`, partagée par tous (les tables de pose sont indexées par elle). Hors le vélo de route, rien n'est
 * chargé avant qu'on le porte. Un échec n'est pas gardé : l'appel suivant réessaie.
 */
export function loadBike(build: BikeBuild = 'road'): Promise<THREE.Group> {
  let p = bikeCache.get(build);
  if (!p) {
    p = loadBikeBuild(build);
    bikeCache.set(build, p);
    p.catch(() => bikeCache.delete(build));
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
  const [avatar, bike, shoes] = await Promise.all([load(URLS[figure].garage), loadBikeBuild('road'), load(shoesUrl)]);
  return { avatar, bike, shoes };
}

/** La monture `build` à soi, pour le garage qui la détruit avec lui : sans toucher à celle de la sortie (`loadBike`). */
export function loadGarageBike(build: BikeBuild): Promise<THREE.Group> {
  return loadBikeBuild(build);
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
