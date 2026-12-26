import * as THREE from 'three/webgpu';

/**
 * Monde « Col des Érables » d'après la planche de style : prairie verte, sapins à étages et feuillus en bulles,
 * rochers et nuages arrondis, clôture en bois, montagnes enneigées à l'horizon, route grise à ligne jaune.
 */
export const PALETTE = {
  sky: new THREE.Color(0x3d8fdc),
  /** Couleur du ciel à l'horizon, et de la brume : le relief lointain s'y fond. */
  horizon: new THREE.Color(0xa9d3ee),
  /** Lueur autour du soleil. */
  sunGlow: new THREE.Color(0xfff1d2),
  grassDark: new THREE.Color(0x4fa63a),
  grassLight: new THREE.Color(0x9fdc58),
  /** Herbe sèche, par plaques. */
  grassDry: new THREE.Color(0xb2de68),
  /** Sol des forêts : il assombrit le terrain sous les arbres, et se voit de loin avant eux. */
  forestFloor: new THREE.Color(0x3a8f48),
  /** Roche à nu sur les pentes raides. */
  cliff: new THREE.Color(0x9a9fa0),
  /** Les deux autres tons des parois d'une vraie montagne : bancs sombres et calcaire clair, en strates. */
  cliffDark: new THREE.Color(0x6c7276),
  cliffLight: new THREE.Color(0xc4bfb2),
  sand: new THREE.Color(0xdcd0a4),
  /** Eau des lacs : claire sur les hauts-fonds, plus sombre au large. */
  waterShallow: new THREE.Color(0x5fc0cf),
  waterDeep: new THREE.Color(0x2f7fc0),
  /** Fond des lacs, là où le terrain affleure sous la surface. */
  lakeBed: new THREE.Color(0x4a9aa6),
  fir: new THREE.Color(0x4fb07e),
  leaf: new THREE.Color(0x78c452),
  /** Érables d'automne : roux, orangé, doré. */
  maple: [new THREE.Color(0xd8502a), new THREE.Color(0xe9872c), new THREE.Color(0xf2b93b)],
  /** Sol de ville : trottoirs et bords de rue, gris chaud. */
  pavement: new THREE.Color(0xa7a49d),
  /** Feuilles tombées au pied des érables. */
  leafLitter: new THREE.Color(0xd99a3e),
  trunk: new THREE.Color(0x8a5c36),
  rock: new THREE.Color(0xb7bcc4),
  road: new THREE.Color(0x62687c),
  centerLine: new THREE.Color(0xf2cf3a),
  edgeLine: new THREE.Color(0xf4f4f0),
  wood: new THREE.Color(0xc4965c),
  gantry: new THREE.Color(0x0e1726),
  accent: '#5BE3C9',
  /** Sur les versants vus de loin (`mountain-tone.ts`) : les bois pris dans leur masse, et l'herbe rase des alpages. */
  canopy: new THREE.Color(0x3f8f52),
  alpage: new THREE.Color(0x94b065),
  /** Rocaille des alpages, au-dessus de la limite des arbres. */
  scree: new THREE.Color(0xa7aa8c),
  cloudTop: new THREE.Color(0xffffff),
  cloudUnder: new THREE.Color(0xb7c9e2),
  snow: new THREE.Color(0xf3f6f9),
  /** L'hiver de Montréal et de Mont-Tremblant : neige au soleil, neige à l'ombre des creux (bleutée), neige tassée du bas-côté, glace des lacs. */
  snowLit: new THREE.Color(0xf4f8fc),
  snowShade: new THREE.Color(0xd6e2ef),
  snowPacked: new THREE.Color(0xc9ced6),
  ice: new THREE.Color(0xcfe3ec),
};
