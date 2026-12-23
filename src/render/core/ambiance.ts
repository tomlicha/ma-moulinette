import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { PALETTE } from './palette';

/**
 * L'ambiance d'un parcours : où est le soleil, de quelle couleur sont sa lumière, le ciel, la brume et les nuages.
 * Le monde est le même ; seule la lumière change, et elle peut changer pendant que la vue tourne (le choix du parcours
 * sur l'accueil).
 */
export interface Ambiance {
  /** Direction du soleil vue du sol, normalisée. */
  sunDirection: THREE.Vector3;
  sunColor: number;
  sunIntensity: number;
  /** Lumière du ciel (d'en haut) et du sol (d'en bas). */
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  /** Ciel au zénith et à l'horizon ; la brume prend la couleur de l'horizon. */
  zenith: THREE.Color;
  horizon: THREE.Color;
  /** Lueur autour du soleil : sa couleur, sa part large et sa part serrée. */
  glow: THREE.Color;
  haloWide: number;
  haloTight: number;
  cloudTop: THREE.Color;
  cloudUnder: THREE.Color;
  /** Densité de la brume : 0,00009 donne 3 % à 2 km, 12 % à 4 km, 40 % à 8 km. */
  fogDensity: number;
  /** Étoiles et Voie lactée dans le ciel, de 0 (jour) à 1 (nuit noire). */
  stars: number;
  /**
   * Lumière propre de la Route arc-en-ciel, de 0 (de jour : des bandes pastel, translucides, comme un vrai arc-en-ciel)
   * à 1 (de nuit : elle brille).
   */
  skyRoadGlow: number;
}

/**
 * Plein jour d'automne : le soleil à 47°, un ciel bleu franc. Soleil fort et lumière du ciel plus faible : les faces à
 * l'ombre restent colorées mais se lisent, les facettes ressortent.
 */
export const DAY: Ambiance = {
  sunDirection: new THREE.Vector3(0.55, 0.78, 0.35).normalize(),
  sunColor: 0xfff1dc,
  sunIntensity: 4.0,
  hemiSky: 0xb8d4ff,
  hemiGround: 0x6a8a52,
  hemiIntensity: 1.3,
  zenith: PALETTE.sky,
  horizon: PALETTE.horizon,
  glow: PALETTE.sunGlow,
  haloWide: 0.16,
  haloTight: 0.4,
  cloudTop: PALETTE.cloudTop,
  cloudUnder: PALETTE.cloudUnder,
  fogDensity: 0.00009,
  stars: 0,
  skyRoadGlow: 0,
};

/** Coucher de soleil, d'après la maquette « Rive du lac » : soleil bas à l'ouest, ciel pêche et lilas, nuages roses. */
export const SUNSET: Ambiance = {
  sunDirection: new THREE.Vector3(-0.8, 0.27, 0.42).normalize(),
  sunColor: 0xffc08a,
  // La moitié du renforcement du jour : le soleil bas étire les ombres sur presque toute la route, qui viraient au
  // bleu-noir avec l'écart entier (captures du 19 décembre 2026).
  sunIntensity: 3.85,
  hemiSky: 0xe6d2dc,
  hemiGround: 0xa89472,
  hemiIntensity: 1.65,
  zenith: new THREE.Color(0x9f93d6),
  horizon: new THREE.Color(0xf5d9c2),
  glow: new THREE.Color(0xfff0c4),
  haloWide: 0.42,
  haloTight: 0.6,
  cloudTop: new THREE.Color(0xffd6c4),
  cloudUnder: new THREE.Color(0xc795ad),
  fogDensity: (0.00016 * 0.00009) / 0.00013, // brume allégée comme celle du jour
  stars: 0,
  skyRoadGlow: 0.25,
};

/**
 * Nuit étoilée, pour la Route arc-en-ciel : une lune basse au sud-est tient lieu de soleil (lumière froide et faible),
 * un ciel bleu nuit, des étoiles et une Voie lactée, des nuages gris-bleu éclairés par la lune. Assez de lumière pour
 * lire le relief et la route au sol ; la route du ciel, elle, brille.
 */
export const NIGHT: Ambiance = {
  sunDirection: new THREE.Vector3(0.45, 0.42, 0.62).normalize(),
  sunColor: 0xb9c8ff,
  sunIntensity: 1.05,
  hemiSky: 0x5a6aa8,
  hemiGround: 0x4b3a6e,
  hemiIntensity: 1.35,
  zenith: new THREE.Color(0x070a1f),
  horizon: new THREE.Color(0x26305e),
  glow: new THREE.Color(0xdfe6ff),
  haloWide: 0.12,
  haloTight: 0.35,
  cloudTop: new THREE.Color(0x6b74a8),
  cloudUnder: new THREE.Color(0x272c55),
  fogDensity: 0.00011,
  stars: 1,
  skyRoadGlow: 1,
};

/**
 * En pleine galaxie, le temps d'un trajet en cabine (`render/world/cabins/`) : le ciel cosmique prend la place du ciel
 * du parcours, et la lumière, la brume et les nuages deviennent violets avec lui.
 */
export const COSMIC: Ambiance = {
  sunDirection: new THREE.Vector3(-0.35, 0.55, 0.5).normalize(),
  sunColor: 0xc9bcff,
  sunIntensity: 1.5,
  hemiSky: 0x8f80ee,
  hemiGround: 0x4a3488,
  hemiIntensity: 2,
  zenith: new THREE.Color(0x04031a),
  horizon: new THREE.Color(0x35216e),
  glow: new THREE.Color(0xc7b2ff),
  haloWide: 0.1,
  haloTight: 0.25,
  // Les nuages se fondent dans la nuit (puis disparaissent, `world.ts`) : le ciel reste net.
  cloudTop: new THREE.Color(0x120d33),
  cloudUnder: new THREE.Color(0x0a0722),
  fogDensity: 0.00008,
  stars: 1,
  skyRoadGlow: 1,
};

const COLOR_KEYS = ['zenith', 'horizon', 'glow', 'cloudTop', 'cloudUnder'] as const;
const HEX_KEYS = ['sunColor', 'hemiSky', 'hemiGround'] as const;
const NUMBER_KEYS = ['sunIntensity', 'hemiIntensity', 'haloWide', 'haloTight', 'fogDensity', 'stars', 'skyRoadGlow'] as const;
const from = new THREE.Color();
const to = new THREE.Color();

/** `a` fondue vers `b` à la part `k` (0 à 1), écrite dans `out` (à réutiliser d'une image à l'autre : rien d'alloué). */
export function blendAmbiance(a: Ambiance, b: Ambiance, k: number, out: Ambiance = copyAmbiance(a)): Ambiance {
  out.sunDirection.copy(a.sunDirection).lerp(b.sunDirection, k).normalize();
  for (const key of COLOR_KEYS) out[key].copy(a[key]).lerp(b[key], k);
  for (const key of HEX_KEYS) out[key] = from.set(a[key]).lerp(to.set(b[key]), k).getHex();
  for (const key of NUMBER_KEYS) out[key] = a[key] + (b[key] - a[key]) * k;
  return out;
}

/** Une ambiance à soi : ses vecteurs et couleurs ne sont pas ceux de `a`. */
function copyAmbiance(a: Ambiance): Ambiance {
  const out = { ...a, sunDirection: a.sunDirection.clone() };
  for (const key of COLOR_KEYS) out[key] = a[key].clone();
  return out;
}

export type Mood = 'day' | 'sunset' | 'night';

export function ambianceFor(mood: Mood | undefined): Ambiance {
  return mood === 'sunset' ? SUNSET : mood === 'night' ? NIGHT : DAY;
}

/** Les couleurs du ciel que lisent les matières (ciel, nuages, eau) : on les change sans rien reconstruire. */
export function createTones(a: Ambiance) {
  const tones = {
    zenith: uniform(a.zenith.clone()),
    horizon: uniform(a.horizon.clone()),
    glow: uniform(a.glow.clone()),
    cloudTop: uniform(a.cloudTop.clone()),
    cloudUnder: uniform(a.cloudUnder.clone()),
    sunDirection: uniform(a.sunDirection.clone()),
    haloWide: uniform(a.haloWide),
    haloTight: uniform(a.haloTight),
    stars: uniform(a.stars),
    skyRoadGlow: uniform(a.skyRoadGlow),
    apply(next: Ambiance) {
      tones.zenith.value.copy(next.zenith);
      tones.horizon.value.copy(next.horizon);
      tones.glow.value.copy(next.glow);
      tones.cloudTop.value.copy(next.cloudTop);
      tones.cloudUnder.value.copy(next.cloudUnder);
      tones.sunDirection.value.copy(next.sunDirection);
      tones.haloWide.value = next.haloWide;
      tones.haloTight.value = next.haloTight;
      tones.stars.value = next.stars;
      tones.skyRoadGlow.value = next.skyRoadGlow;
    },
  };
  return tones;
}

export type Tones = ReturnType<typeof createTones>;
