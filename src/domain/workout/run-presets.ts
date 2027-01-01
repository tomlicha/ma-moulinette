import { tr } from '../../shared/i18n/tr';
import { DEFAULT_RUNNER } from '../run/runner-params';
import { BLOCK_LABEL, syncRunDurations, type BlockType, type EditorBlock } from './blocks';
import type { BlockPreset, PresetCategoryInfo } from './presets';

/**
 * Blocs préfaits de la course à pied, pour l'étagère de l'écran Séances quand la séance ouverte est une séance de course
 * (docs/design/course-a-pied.md, « Séances en allure »). Les intensités sont des fractions de la **vitesse au seuil**
 * (1,05 = 5 % plus vite que l'allure au seuil), rangées comme les zones d'allure (domain/run/pace-zones.ts) : Endurance
 * de 78 à 88 %, Tempo de 88 à 95 %, Seuil de 95 à 102 %, VO2max de 102 à 110 %, Vitesse au-delà.
 *
 * Les blocs à la distance gardent une durée estimée à l'allure au seuil par défaut ; l'éditeur la recalcule pour le coureur.
 */
export const RUN_PRESET_CATEGORIES: PresetCategoryInfo[] = [
  { id: 'warm', name: tr('Échauffement'), zone: 'z2' },
  { id: 'endu', name: tr('Footing'), zone: 'z2' },
  { id: 'sweet', name: tr('Tempo'), zone: 'z3' },
  { id: 'thr', name: tr('Seuil'), zone: 'z4' },
  { id: 'vo2', name: 'VMA', zone: 'z5' },
  { id: 'spr', name: tr('Vitesse'), zone: 'z6' },
  { id: 'cool', name: tr('Retour au calme'), zone: 'z1' },
];

type Interval = Extract<EditorBlock, { type: 'intervals' }>;

/** Intervalles au temps ; `onM` / `offM` les font courir à la distance. */
const intervals = (repeat: number, onS: number, onPower: number, offS: number, offPower: number, dist: Partial<Pick<Interval, 'onM' | 'offM'>> = {}): EditorBlock => ({
  type: 'intervals',
  repeat,
  onS,
  offS,
  onPower,
  offPower,
  ...dist,
});

const est = (blocks: EditorBlock[]) => syncRunDurations(blocks, DEFAULT_RUNNER.thresholdPaceSPerKm);

export const RUN_BLOCK_PRESETS: BlockPreset[] = [
  { id: 'run-warm-progressive', category: 'warm', name: tr('Progressif'), blocks: [{ type: 'warmup', durationS: 600, from: 0.7, to: 0.85 }] },
  { id: 'run-warm-lines', category: 'warm', name: tr('Avec 4 lignes droites'), blocks: [{ type: 'warmup', durationS: 480, from: 0.7, to: 0.82 }, intervals(4, 20, 1.12, 40, 0.7)] },
  { id: 'run-endu-30', category: 'endu', name: tr('Footing 30 min'), blocks: [{ type: 'steady', durationS: 1800, power: 0.82 }] },
  { id: 'run-endu-6k', category: 'endu', name: tr('Footing 6 km'), blocks: est([{ type: 'steady', durationS: 0, power: 0.82, distanceM: 6000 }]) },
  { id: 'run-tempo-3x8', category: 'sweet', name: tr('Tempo 3 × 8 min'), blocks: [intervals(3, 480, 0.92, 120, 0.75)] },
  { id: 'run-tempo-5k', category: 'sweet', name: tr('Tempo 5 km'), blocks: est([{ type: 'steady', durationS: 0, power: 0.92, distanceM: 5000 }]) },
  { id: 'run-thr-2x10', category: 'thr', name: tr('Seuil 2 × 10 min'), blocks: [intervals(2, 600, 1, 180, 0.75)] },
  { id: 'run-thr-3x2k', category: 'thr', name: tr('Seuil 3 × 2 km'), blocks: est([intervals(3, 0, 1, 120, 0.75, { onM: 2000 })]) },
  { id: 'run-vma-5x1k', category: 'vo2', name: '5 × 1 000 m', blocks: est([intervals(5, 0, 1.05, 120, 0.65, { onM: 1000 })]) },
  { id: 'run-vma-10x1', category: 'vo2', name: tr('VMA 10 × 1 min'), blocks: [intervals(10, 60, 1.08, 60, 0.7)] },
  { id: 'run-spd-10x400', category: 'spr', name: '10 × 400 m', blocks: est([intervals(10, 0, 1.12, 0, 0.65, { onM: 400, offM: 200 })]) },
  { id: 'run-spd-30-30', category: 'spr', name: '30/30 × 12', blocks: [intervals(12, 30, 1.15, 30, 0.65)] },
  { id: 'run-cool-8', category: 'cool', name: tr('Retour au calme'), blocks: [{ type: 'cooldown', durationS: 480, from: 0.75, to: 0.65 }] },
  { id: 'run-cool-down', category: 'cool', name: tr('Descente progressive'), blocks: [{ type: 'cooldown', durationS: 600, from: 0.8, to: 0.6 }] },
];

/**
 * Blocs par zone d'allure (onglet « Par zone ») : pour chaque zone, un palier au milieu de la zone et des intervalles dont
 * l'effort y tombe. Colonnes : zone, nom, palier (fraction, minutes), intervalles (répétitions, effort en s, fraction,
 * récupération en s, fraction).
 */
const ZONE_BLOCKS: [PresetCategoryInfo['zone'], string, [number, number], [number, number, number, number, number]][] = [
  ['z1', tr('Récupération'), [0.7, 10], [6, 120, 0.74, 60, 0.6]],
  ['z2', tr('Endurance'), [0.83, 20], [4, 300, 0.84, 60, 0.7]],
  ['z3', tr('Tempo'), [0.92, 10], [3, 480, 0.92, 120, 0.75]],
  ['z4', tr('Seuil'), [0.98, 10], [3, 480, 0.98, 180, 0.75]],
  ['z5', 'VO2max', [1.05, 5], [5, 180, 1.05, 120, 0.7]],
  ['z6', tr('Vitesse'), [1.15, 1], [8, 30, 1.15, 60, 0.65]],
];
const effortText = (s: number) => (s % 60 === 0 ? `${s / 60} min` : `${s} s`);
export const RUN_ZONE_PRESETS: { id: string; name: string; blocks: EditorBlock[] }[] = ZONE_BLOCKS.flatMap(([z, name, [power, min], [repeat, onS, onPower, offS, offPower]]) => [
  { id: `run-zone-${z}`, name: `${z.toUpperCase()} ${name} ${min} min`, blocks: [{ type: 'steady', durationS: min * 60, power } as EditorBlock] },
  { id: `run-zone-${z}-int`, name: `${z.toUpperCase()} ${name} ${repeat}×${effortText(onS)}`, blocks: [intervals(repeat, onS, onPower, offS, offPower)] },
]);

/** Bloc par défaut d'une séance de course : des allures de coureur (un échauffement à 45 % de la vitesse au seuil, c'est marcher). */
export function runDefaultBlock(type: BlockType): EditorBlock {
  switch (type) {
    case 'warmup':
      return { type, durationS: 600, from: 0.7, to: 0.85 };
    case 'cooldown':
      return { type, durationS: 480, from: 0.75, to: 0.65 };
    case 'ramp':
      return { type, durationS: 600, from: 0.8, to: 1 };
    case 'steady':
      return { type, durationS: 600, power: 0.85 };
    case 'intervals':
      return { type, repeat: 6, onS: 180, offS: 120, onPower: 1.05, offPower: 0.7 };
    case 'free':
      return { type, durationS: 600 };
  }
}

export const runBlankPresets = (): { id: string; name: string; blocks: EditorBlock[] }[] =>
  (['warmup', 'steady', 'intervals', 'ramp', 'free', 'cooldown'] as BlockType[]).map((t) => ({ id: `run-blank-${t}`, name: BLOCK_LABEL[t], blocks: [runDefaultBlock(t)] }));
