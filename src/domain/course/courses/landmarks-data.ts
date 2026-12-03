// Fichier produit par tools/routes/landmarks.mjs : ne pas modifier à la main. © les contributeurs d'OpenStreetMap (ODbL).
import type { RoadCharacter, SiteModel } from '../network';

/**
 * Un site au bord d'une route mesurée : sa position dans le plan local de la région (x vers l'est, z vers le sud, en
 * m) et son abscisse le long du tracé mesuré de la route `road`. En commentaire, l'élément OpenStreetMap d'où viennent
 * la position et le nom (hors du code chargé au lancement, dont le poids est compté).
 */
export interface MeasuredSite {
  road: string;
  s: number;
  x: number;
  z: number;
  name: string;
  model: SiteModel;
}

/** Panneau d'entrée de commune, à l'abscisse `s` : `name` dans le sens du tracé, `back` dans l'autre. */
export interface MeasuredEntry {
  road: string;
  s: number;
  model: SiteModel;
  name: string;
  back: string;
}

/** Allure de la chaussée de `from` à `to` le long du tracé mesuré. */
export interface MeasuredStretch {
  road: string;
  from: number;
  to: number;
  character: RoadCharacter;
}

/** Un pont de `from` à `to` le long du tracé mesuré, et son nom s'il en a un. */
export interface MeasuredBridge {
  road: string;
  from: number;
  to: number;
  name: string;
}

export interface MeasuredLandmarks {
  sites: MeasuredSite[];
  entries: MeasuredEntry[];
  stretches: MeasuredStretch[];
  bridges: MeasuredBridge[];
}

export const REAL_LANDMARKS: Record<'alpe' | 'montreal' | 'tremblant', MeasuredLandmarks> = {
  alpe: {
    sites: [
      { road: 'd211', s: 3870, x: 896, z: -1064, name: 'Église Saint-Pierre de La Garde', model: 'church' }, // way/219664661
      { road: 'd211', s: 8846, x: 1608, z: -2214, name: 'Église Saint-Ferréol', model: 'chapel' }, // way/613776579
      { road: 'd211', s: 9528, x: 1948, z: -2599, name: 'Église Sainte-Anne de Huez', model: 'church' }, // way/105756495
      { road: 'd211', s: 14489, x: 3039, z: -4059, name: 'Les vainqueurs de l’Alpe', model: 'monument' }, // node/13252297953
    ],
    entries: [
      { road: 'd211', s: 2487, model: 'entry-fr', name: 'La Garde', back: 'Le Bourg-d’Oisans' },
      { road: 'd211', s: 5838, model: 'entry-fr', name: 'Huez', back: 'La Garde' },
    ],
    stretches: [
      { road: 'd211', from: 0, to: 340, character: 'town' },
      { road: 'd211', from: 700, to: 1440, character: 'town' },
      { road: 'd211', from: 9320, to: 10400, character: 'town' },
      { road: 'd211', from: 13600, to: 13760, character: 'town' },
      { road: 'd211', from: 14000, to: 14624, character: 'town' },
    ],
    bridges: [],
  },
  montreal: {
    sites: [
      { road: 'parc', s: 0, x: -33, z: 46, name: 'Monument George-Étienne-Cartier', model: 'monument' }, // way/143352036
      { road: 'camillien', s: 1310, x: -595, z: 463, name: 'Belvédère Camillien-Houde', model: 'viewpoint' }, // way/410948563
      { road: 'camillien', s: 1525, x: -242, z: 640, name: 'Croix du mont Royal', model: 'cross' }, // node/1330276952
      { road: 'polytechnique', s: 984, x: -2503, z: 2496, name: 'Oratoire Saint-Joseph', model: 'dome' }, // relation/6275154
      { road: 'polytechnique', s: 2778, x: -2394, z: 1296, name: 'Pavillon Roger-Gaudry', model: 'tower' }, // way/4637289
      { road: 'polytechnique', s: 2862, x: -2188, z: 1116, name: 'Polytechnique Montréal', model: 'campus' }, // relation/17696790
      { road: 'pagnuelo', s: 934, x: -2077, z: 387, name: 'Pavillon Marie-Victorin', model: 'campus' }, // relation/34365
    ],
    entries: [],
    stretches: [
      { road: 'parc', from: 0, to: 612, character: 'town' },
      { road: 'camillien', from: 0, to: 2980, character: 'park' },
      { road: 'camillien', from: 2980, to: 3454, character: 'town' },
      { road: 'polytechnique', from: 0, to: 3337, character: 'town' },
      { road: 'pagnuelo', from: 0, to: 3551, character: 'town' },
      { road: 'parcBas', from: 0, to: 477, character: 'town' },
    ],
    bridges: [],
  },
  tremblant: {
    sites: [
      { road: 'station', s: 143, x: -425, z: -133, name: 'Chapelle Saint-Bernard', model: 'chapel' }, // way/287955425
      { road: 'jovite', s: 3013, x: -1407, z: 10115, name: 'Monument Ironman', model: 'monument' }, // node/11860852248
      { road: 'jovite', s: 3247, x: -866, z: 9964, name: 'Église de Saint-Jovite', model: 'church' }, // node/2382543838
    ],
    entries: [
      { road: 'route117', s: 3137, model: 'entry-qc', name: 'La Conception', back: 'Mont-Tremblant' },
      { road: 'route117', s: 16012, model: 'entry-qc', name: 'Labelle', back: 'La Conception' },
    ],
    stretches: [
      { road: 'station', from: 0, to: 640, character: 'town' },
      { road: 'ryan', from: 0, to: 840, character: 'town' },
      { road: 'route117', from: 220, to: 600, character: 'ramp' },
      { road: 'route117', from: 600, to: 22640, character: 'highway' },
      { road: 'route117', from: 22640, to: 23159, character: 'ramp' },
      { road: 'jovite', from: 2220, to: 3247, character: 'town' },
      { road: 'duplessis', from: 0, to: 8817, character: 'country' },
    ],
    bridges: [
      { road: 'jovite', from: 2935, to: 2996, name: '' }, // way/229690425
      { road: 'route117', from: 7013, to: 7074, name: '' }, // way/228157594
      { road: 'route117', from: 7454, to: 7604, name: '' }, // way/228157067
      { road: 'route117', from: 20458, to: 20504, name: '' }, // way/446230966
      { road: 'ryan', from: 2247, to: 2340, name: 'Pont Beauvallon' }, // way/226420358
      { road: 'ryan', from: 5268, to: 5386, name: 'Pont de la Diable' }, // way/226312832
    ],
  },
};
