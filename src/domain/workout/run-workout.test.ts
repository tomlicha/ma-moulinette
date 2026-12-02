import { describe, expect, it } from 'vitest';
import { canRunDistance, describeBlock, nudgeDuration, partDistance, setPartByDistance, setPartDistance, splitIntervals } from './block-ops';
import { blocksToWorkout, syncRunDurations, toZwo, validateBlocks, workoutToBlocks, type EditorBlock } from './blocks';
import type { Workout } from './model';
import { parseZwo } from './parse-zwo';
import { RUN_BLOCK_PRESETS, RUN_PRESET_CATEGORIES, RUN_ZONE_PRESETS, runBlankPresets } from './run-presets';
import { WorkoutRunner } from './runner';
import { SAMPLE_WORKOUTS, samplesFor } from './samples';
import { estimatedDistanceM, formatDistance, formatKm, rideScale, runDurationS, runScale, runZoneOf } from './scale';
import { parseWorkout } from './runner';

/** Séance de course : 5 min d'échauffement, 3 × (1 000 m à 105 % + 2 min à 70 %). Seuil à 5:00 /km. */
const PACE = 300;
const blocks: EditorBlock[] = syncRunDurations(
  [
    { type: 'steady', durationS: 300, power: 0.8 },
    { type: 'intervals', repeat: 3, onS: 0, offS: 120, onPower: 1.05, offPower: 0.7, onM: 1000 },
  ],
  PACE,
);
const run = (): Workout => blocksToWorkout('5 × 1 000', undefined, blocks, 'run');

describe('échelle d’allure', () => {
  it('écrit une fraction de la vitesse au seuil en allure et en km/h', () => {
    const sc = runScale(PACE);
    expect(sc.value(1)).toBe('5:00 /km');
    expect(sc.short(1.05)).toBe('4:46');
    expect(sc.extra(1.05)).toBe('12,6 km/h');
    expect(sc.refLabel).toBe('Seuil · 5:00 /km');
    expect(sc.parse('4:46')).toBeCloseTo(300 / 286, 5);
    expect(sc.parse('n’importe')).toBeUndefined();
  });

  it('range les fractions dans les zones d’allure, pas de puissance', () => {
    expect(runZoneOf(0.7)).toBe('z1');
    expect(runZoneOf(0.82)).toBe('z2');
    expect(runZoneOf(1)).toBe('z4');
    expect(runZoneOf(1.05)).toBe('z5');
    expect(runZoneOf(1.12)).toBe('z6');
    expect(rideScale(250).zoneOf(1.05)).toBe('z4');
  });

  it('estime la durée d’une distance à son allure', () => {
    expect(runDurationS(1000, 1, PACE)).toBe(300);
    expect(runDurationS(1000, 1.05, PACE)).toBe(286);
  });

  it('dit les distances comme un coureur', () => {
    expect(formatDistance(400)).toBe('400 m');
    expect(formatDistance(1000)).toBe('1 000 m');
    expect(formatDistance(1500)).toBe('1,5 km');
    expect(formatDistance(6000)).toBe('6 km');
    expect(formatKm(8130)).toBe('8,1 km');
  });

  it('estime la distance d’une séance : les paliers à la distance pour leur distance, les autres à leur allure', () => {
    // 5 min à 80 % de 3,33 m/s = 800 m ; 3 × 1 000 m ; 3 × 2 min à 70 % = 3 × 280 m.
    expect(estimatedDistanceM(run().steps, PACE)).toBeCloseTo(800 + 3000 + 840, 0);
  });
});

describe('blocs de course', () => {
  it('tient la durée des parties à la distance à jour, sans toucher aux autres', () => {
    expect(blocks[1]).toMatchObject({ onS: 286, offS: 120 });
    const faster = syncRunDurations([{ ...blocks[1]!, onPower: 1.1 } as EditorBlock], PACE)[0]!;
    expect(faster).toMatchObject({ onS: 273, offS: 120 });
    expect(syncRunDurations(blocks, PACE)[0]).toBe(blocks[0]);
  });

  it('déplie un intervalle à la distance en paliers à la distance', () => {
    const w = run();
    expect(w.sport).toBe('run');
    expect(w.steps.filter((s) => s.kind === 'on').every((s) => s.distanceM === 1000)).toBe(true);
    expect(w.steps.filter((s) => s.kind === 'off').every((s) => s.distanceM === undefined)).toBe(true);
  });

  it('passe une partie de la distance au temps et retour', () => {
    const iv = blocks[1]!;
    expect(canRunDistance(iv)).toBe(true);
    expect(canRunDistance({ type: 'warmup', durationS: 600, from: 0.7, to: 0.85 })).toBe(false);
    const timed = setPartByDistance(iv, 'on', false, PACE);
    expect(partDistance(timed, 'on')).toBeUndefined();
    expect(timed).toMatchObject({ onS: 285 });
    // 2 min à 70 % du seuil : 280 m, arrondis à 300 m.
    const offByDistance = setPartByDistance(iv, 'off', true, PACE);
    expect(partDistance(offByDistance, 'off')).toBe(300);
    expect(setPartDistance(iv, 'on', 20)).toMatchObject({ onM: 50 });
    expect(nudgeDuration(iv, 15)).toMatchObject({ onM: 1100 });
    expect(nudgeDuration({ type: 'steady', durationS: 600, power: 0.8, distanceM: 2000 }, -15)).toMatchObject({ distanceM: 1900 });
  });

  it('garde la distance en séparant les répétitions', () => {
    expect(splitIntervals(blocks[1]!)[0]).toMatchObject({ type: 'steady', distanceM: 1000 });
  });

  it('décrit le bloc en allures', () => {
    expect(describeBlock(blocks[1]!, runScale(PACE))).toBe(
      'Intervalles · 3 × 1 000 m à 105 % (4:46 /km, VO2max), récupération 2:00 à 70 % (7:09 /km)',
    );
  });

  it('refuse une allure ou une distance hors bornes', () => {
    expect(validateBlocks(blocks, 'run')).toEqual([]);
    expect(validateBlocks([{ type: 'steady', durationS: 60, power: 0.2 }], 'run')[0]).toMatch(/allure entre 30 et 200 %/);
    expect(validateBlocks([{ type: 'steady', durationS: 60, power: 1, distanceM: 10 }], 'run')[0]).toMatch(/distance entre 50 m/);
  });
});

describe('.zwo d’une séance de course', () => {
  it('se relit à l’identique : sport, distances et allures', () => {
    const xml = toZwo('5 × 1 000', undefined, blocks, 'run');
    expect(xml).toContain('<sportType>run</sportType>');
    expect(xml).toContain('OnDistance="1000"');
    const back = parseZwo(xml);
    expect(back.sport).toBe('run');
    expect(workoutToBlocks(back, 250).blocks).toEqual(blocks);
  });

  it('une séance de vélo reste une séance de vélo', () => {
    const xml = toZwo('Vélo', undefined, [{ type: 'steady', durationS: 600, power: 0.9 }]);
    expect(xml).toContain('<sportType>bike</sportType>');
    expect(parseZwo(xml).sport).toBeUndefined();
  });
});

describe('déroulé d’une séance de course', () => {
  it('termine un palier à la distance au bout de ses mètres, quel que soit le temps', () => {
    const r = new WorkoutRunner(run(), 250, 1, PACE);
    let s = r.advance(300, 900); // l'échauffement au temps : la distance n'y compte pas
    expect(s.stepIndex).toBe(1);
    expect(s.stepDistanceM).toBe(1000);
    s = r.advance(600, 600); // dix minutes de marche : 600 m seulement
    expect(s.stepIndex).toBe(1);
    expect(s.stepRemainingM).toBe(400);
    expect(s.stepElapsedS).toBeCloseTo(0.6 * 286, 5);
    s = r.advance(10, 450); // les 50 m de trop ne comptent pas pour la récupération, au temps
    expect(s.stepIndex).toBe(2);
    expect(s.stepElapsedS).toBe(0);
    expect(s.stepRemainingM).toBeUndefined();
  });

  it('donne des vitesses visées, intensité comprise, et jamais de watts', () => {
    const r = new WorkoutRunner(run(), 250, 1, PACE);
    let s = r.advance(300, 0);
    expect(s.targetW).toBeUndefined();
    expect(s.targetSpeedMs).toBeCloseTo(3.5, 5);
    expect(s.nextTargetSpeedMs).toBeCloseTo((0.7 * 1000) / 300, 5);
    r.intensity = 1.02;
    s = r.state();
    expect(s.targetSpeedMs).toBeCloseTo(3.57, 5);
  });

  it('place la séance sur son profil prévu : un palier à la distance compte pour sa part courue', () => {
    const r = new WorkoutRunner(run(), 250, 1, PACE);
    r.advance(300, 0);
    const s = r.advance(200, 500);
    expect(s.elapsedS).toBeCloseTo(300 + 143, 5);
    expect(s.totalS).toBe(300 + 3 * (286 + 120));
  });

  it('va au bout et passe un bloc entier', () => {
    const r = new WorkoutRunner(run(), 250, 1, PACE);
    r.advance(300, 0);
    expect(r.skip().stepIndex).toBe(6); // fini : le dernier palier reste affiché
    expect(r.state().done).toBe(true);
  });
});

describe('blocs préfaits et modèles de course', () => {
  it('chaque bloc préfait est valide, et son effort tombe dans la zone d’allure de son type', () => {
    for (const p of RUN_BLOCK_PRESETS) {
      expect(validateBlocks(p.blocks, 'run'), p.id).toEqual([]);
      const cat = RUN_PRESET_CATEGORIES.find((c) => c.id === p.category)!;
      const main = p.blocks.map((b) => (b.type === 'intervals' ? b.onPower : b.type === 'steady' ? b.power : b.type === 'free' ? 0 : Math.max(b.from, b.to)));
      if (p.category !== 'warm' && p.category !== 'cool') expect(runZoneOf(Math.max(...main)), p.id).toBe(cat.zone);
    }
    for (const p of [...RUN_ZONE_PRESETS, ...runBlankPresets()]) expect(validateBlocks(p.blocks, 'run'), p.id).toEqual([]);
  });

  it('les blocs à la distance ont une durée estimée', () => {
    const k = RUN_BLOCK_PRESETS.find((p) => p.id === 'run-vma-5x1k')!.blocks[0]!;
    expect(k).toMatchObject({ onM: 1000, onS: 286 });
  });

  it('les modèles de course se lisent en séances de course', () => {
    const runs = samplesFor('run');
    expect(runs.length).toBe(3);
    for (const s of runs) expect(parseWorkout(s.fileName, s.text).sport, s.id).toBe('run');
    expect(samplesFor(undefined).every((s) => !s.sport)).toBe(true);
    expect(samplesFor('ride').length + runs.length).toBe(SAMPLE_WORKOUTS.length);
    const k = parseWorkout('course-5x1000.zwo', SAMPLE_WORKOUTS.find((s) => s.id === 'course-5x1000')!.text);
    expect(k.steps.filter((s) => s.distanceM === 1000)).toHaveLength(5);
  });
});
