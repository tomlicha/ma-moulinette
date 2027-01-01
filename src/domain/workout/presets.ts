import { tr } from '../../shared/i18n/tr';
import { blockDurationS, BLOCK_LABEL, defaultBlock, type BlockType, type EditorBlock } from './blocks';

/**
 * Blocs préfaits de l'étagère de l'écran Séances (docs/design/seances.md, piste S) : des blocs d'entraînement qui ont un
 * sens (nom, durée et intensité connus), rangés par type donc par zone de couleur. Les puissances sont des fractions de FTP.
 * Chaque type d'effort (Endurance à Sprint) propose **un bloc d'intervalles et un bloc simple continu**.
 */
export type PresetCategory = 'warm' | 'endu' | 'sweet' | 'thr' | 'vo2' | 'spr' | 'cool';

export interface PresetCategoryInfo {
  id: PresetCategory;
  name: string;
  /** Zone de couleur de la pastille (voir `zoneOf`). */
  zone: 'z1' | 'z2' | 'z3' | 'z4' | 'z5' | 'z6';
}

export const PRESET_CATEGORIES: PresetCategoryInfo[] = [
  { id: 'warm', name: tr('Échauffement'), zone: 'z2' },
  { id: 'endu', name: tr('Endurance'), zone: 'z2' },
  { id: 'sweet', name: tr('Sweet spot'), zone: 'z3' },
  { id: 'thr', name: tr('Seuil'), zone: 'z4' },
  { id: 'vo2', name: 'VO2 max', zone: 'z5' },
  { id: 'spr', name: 'Sprint', zone: 'z6' },
  { id: 'cool', name: tr('Retour au calme'), zone: 'z1' },
];

export interface BlockPreset {
  id: string;
  category: PresetCategory;
  name: string;
  blocks: EditorBlock[];
}

const intervals = (repeat: number, onS: number, onPower: number, offS: number, offPower: number): EditorBlock => ({ type: 'intervals', repeat, onS, offS, onPower, offPower });

export const BLOCK_PRESETS: BlockPreset[] = [
  { id: 'warm-progressive', category: 'warm', name: tr('Progressif'), blocks: [{ type: 'warmup', durationS: 600, from: 0.45, to: 0.75 }] },
  { id: 'warm-accel', category: 'warm', name: tr('Avec 3 accélérations'), blocks: [{ type: 'warmup', durationS: 360, from: 0.45, to: 0.65 }, intervals(3, 30, 1.15, 90, 0.55)] },
  { id: 'endu-3x15', category: 'endu', name: tr('Endurance 3×15'), blocks: [intervals(3, 900, 0.68, 180, 0.5)] },
  { id: 'endu-45', category: 'endu', name: tr('Endurance 45 min'), blocks: [{ type: 'steady', durationS: 2700, power: 0.7 }] },
  { id: 'sweet-2x20', category: 'sweet', name: 'Sweet spot 2×20', blocks: [intervals(2, 1200, 0.9, 300, 0.55)] },
  { id: 'sweet-30', category: 'sweet', name: 'Sweet spot 30 min', blocks: [{ type: 'steady', durationS: 1800, power: 0.9 }] },
  { id: 'thr-3x10', category: 'thr', name: tr('Seuil 3×10'), blocks: [intervals(3, 600, 1, 300, 0.55)] },
  { id: 'thr-20', category: 'thr', name: tr('Seuil 20 min'), blocks: [{ type: 'steady', durationS: 1200, power: 1 }] },
  { id: 'vo2-5x4', category: 'vo2', name: 'VO2 5×4', blocks: [intervals(5, 240, 1.2, 240, 0.5)] },
  { id: 'vo2-5', category: 'vo2', name: 'VO2 5 min', blocks: [{ type: 'steady', durationS: 300, power: 1.15 }] },
  { id: 'spr-30-30', category: 'spr', name: '30/30 × 10', blocks: [intervals(10, 30, 1.28, 30, 0.5)] },
  { id: 'spr-30s', category: 'spr', name: 'Sprint 30 s', blocks: [{ type: 'steady', durationS: 30, power: 1.5 }] },
  { id: 'cool-10', category: 'cool', name: tr('Retour au calme'), blocks: [{ type: 'cooldown', durationS: 600, from: 0.65, to: 0.4 }] },
  { id: 'cool-down', category: 'cool', name: tr('Descente progressive'), blocks: [{ type: 'cooldown', durationS: 480, from: 0.7, to: 0.35 }] },
];

/**
 * Blocs par zone de puissance (onglet « Par zone »), Z1 à Z6 : pour chaque zone **un bloc simple** (un palier constant au
 * milieu de la zone) et **un bloc d'intervalles** dont l'effort est dans la même zone. Les récupérations sont plus basses.
 * Colonnes : zone, nom, palier simple (puissance, minutes), intervalles (répétitions, effort en s, puissance, récupération en s, puissance).
 */
const ZONE_BLOCKS: [PresetCategoryInfo['zone'], string, [number, number], [number, number, number, number, number]][] = [
  ['z1', tr('Récupération'), [0.45, 10], [6, 120, 0.5, 60, 0.35]],
  ['z2', tr('Endurance'), [0.65, 10], [4, 300, 0.68, 120, 0.45]],
  ['z3', tr('Tempo'), [0.85, 10], [3, 480, 0.85, 180, 0.5]],
  ['z4', tr('Seuil'), [0.98, 10], [3, 480, 0.98, 240, 0.5]],
  ['z5', 'VO2max', [1.13, 5], [5, 180, 1.13, 180, 0.5]],
  ['z6', tr('Anaérobie'), [1.3, 3], [8, 30, 1.3, 90, 0.45]],
];
/** « 3 min » ou « 30 s » : la durée d'un effort, dans le nom du bloc. */
const effortText = (s: number) => (s % 60 === 0 ? `${s / 60} min` : `${s} s`);
export const ZONE_PRESETS: { id: string; name: string; blocks: EditorBlock[] }[] = ZONE_BLOCKS.flatMap(([z, name, [power, min], [repeat, onS, onPower, offS, offPower]]) => [
  { id: `zone-${z}`, name: `${z.toUpperCase()} ${name} ${min} min`, blocks: [{ type: 'steady', durationS: min * 60, power } as EditorBlock] },
  { id: `zone-${z}-int`, name: `${z.toUpperCase()} ${name} ${repeat}×${effortText(onS)}`, blocks: [intervals(repeat, onS, onPower, offS, offPower)] },
]);

/** Blocs vierges : les six types, avec leurs valeurs par défaut, à retoucher (ce que proposaient les anciens boutons d'ajout). */
export const BLANK_TYPES: BlockType[] = ['warmup', 'steady', 'intervals', 'ramp', 'free', 'cooldown'];
export const blankPresets = (): { id: string; name: string; blocks: EditorBlock[] }[] =>
  BLANK_TYPES.map((t) => ({ id: `blank-${t}`, name: BLOCK_LABEL[t], blocks: [defaultBlock(t)] }));

/** Puissance « principale » d'un bloc, en fraction de FTP : l'effort pour des intervalles, la plus haute pour une montée. */
export function mainPower(b: EditorBlock): number | undefined {
  switch (b.type) {
    case 'intervals':
      return b.onPower;
    case 'steady':
      return b.power;
    case 'free':
      return undefined;
    default:
      return Math.max(b.from, b.to);
  }
}

export interface PresetSummary {
  durationS: number;
  /** Intensité principale en fraction de FTP ; `undefined` pour un bloc libre. */
  power?: number;
}

/** Durée totale et intensité principale d'un ensemble de blocs, pour l'étiquette d'une carte. */
export function summarizeBlocks(blocks: EditorBlock[]): PresetSummary {
  const powers = blocks.map(mainPower).filter((p): p is number => p !== undefined);
  return { durationS: blocks.reduce((t, b) => t + blockDurationS(b), 0), power: powers.length ? Math.max(...powers) : undefined };
}
