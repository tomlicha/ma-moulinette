import { tr } from '../shared/i18n/tr';
import type { EditorBlock } from '../domain/workout/blocks';
import type { WorkoutLibrary, WorkoutSource } from '../domain/workout/library';
import type { Workout, WorkoutStep } from '../domain/workout/model';
import { zoneRangesW } from '../domain/workout/zones';

export type ImportProvider = WorkoutSource['provider'];

export interface ImportedWorkout {
  workout: Workout;
  source: { provider: ImportProvider; workoutKey?: string; scheduledAt?: string };
}
/** Ce qui distingue un fournisseur d'un autre : son nom dans la bibliothèque, le préfixe des identifiants et le nom montré. */
export interface ProviderProfile { provider: ImportProvider; idPrefix: string; label: string }
export interface ImportResult { created: number; updated: number; unchanged: number; skipped: number; }

function blocksFromWorkout(workout: Workout, ftpW: number, ergMode: boolean): EditorBlock[] {
  return workout.steps.map((step: WorkoutStep): EditorBlock => {
    const cadence = { ...(step.cadenceRpm ? { cadenceRpm: step.cadenceRpm } : {}), ...(step.cadenceRpmTo !== undefined ? { cadenceRpmTo: step.cadenceRpmTo } : {}) };
    if (step.zoneIndex !== undefined) {
      const range = zoneRangesW(ftpW)[step.zoneIndex - 1];
      if (!range) return { type: 'free', durationS: step.durationS };
      const lowW = range.fromW ?? 0;
      const highW = range.toW ?? Math.round(ftpW * 1.5);
      const low = lowW / ftpW;
      const high = highW / ftpW;
      return { type: 'steady', durationS: step.durationS, power: ergMode ? (low + high) / 2 : low, ...(!ergMode ? { powerTo: high } : {}), ...cadence };
    }
    if (step.targetRange && step.target.kind !== 'free') {
      const from = step.target.kind === 'ftp' ? step.target.from : step.target.from / ftpW;
      const to = step.target.kind === 'ftp' ? step.target.to : step.target.to / ftpW;
      return { type: 'steady', durationS: step.durationS, power: ergMode ? (from + to) / 2 : from, ...(!ergMode ? { powerTo: to } : {}), ...cadence };
    }
    if (step.kind === 'warmup' || step.kind === 'cooldown' || step.kind === 'ramp') {
      const from = step.target.kind === 'ftp' ? step.target.from : step.target.kind === 'watts' ? step.target.from / ftpW : 0.5;
      const to = step.target.kind === 'ftp' ? step.target.to : step.target.kind === 'watts' ? step.target.to / ftpW : from;
      return { type: step.kind, durationS: step.durationS, from, to, ...cadence };
    }
    if (step.target.kind === 'free') return { type: 'free', durationS: step.durationS };
    const from = step.target.kind === 'ftp' ? step.target.from : step.target.from / ftpW;
    return { type: 'steady', durationS: step.durationS, power: from, ...cadence };
  });
}

/** Stable cross-device ID: independent imports of the same provider workout converge to one record. */
function stableWorkoutId(idPrefix: string, externalId: string): string {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904223;
  let h4 = 2773480762;
  for (let i = 0; i < externalId.length; i += 1) {
    const code = externalId.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ code, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ code, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ code, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ code, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  const hash = [h1, h2, h3, h4].map((part) => (part >>> 0).toString(16).padStart(8, '0')).join('');
  return `${idPrefix}-${hash}`;
}

function sourceOf(provider: ImportProvider, item: ImportedWorkout): WorkoutSource | undefined {
  const externalId = item.source.workoutKey?.trim();
  if (!externalId) return undefined;
  return { provider, externalId, ...(item.source.scheduledAt ? { scheduledAt: item.source.scheduledAt } : {}) };
}

/** Orchestration applicative : transforme les séances du fournisseur, les déduplique et met à jour les imports existants. */
export function importProviderWorkouts(options: {
  profile: ProviderProfile;
  library: Pick<WorkoutLibrary, 'list' | 'save' | 'remove'>;
  workouts: ImportedWorkout[];
  ftpW: number;
  /** true = fixed ERG midpoint; false = preserve the full target interval. */
  ergMode?: boolean;
}): ImportResult {
  const ftpW = Number.isFinite(options.ftpW) && options.ftpW > 0 ? options.ftpW : 1;
  const { profile } = options;
  const result: ImportResult = { created: 0, updated: 0, unchanged: 0, skipped: 0 };

  for (const item of options.workouts) {
    const mapped = item.workout;
    const source = sourceOf(profile.provider, item);
    if (!mapped.steps.length || !source) { result.skipped++; continue; }
    const blocks = blocksFromWorkout(mapped, ftpW, options.ergMode ?? true);
    const warnings = [...mapped.warnings];
    if (mapped.steps.some((step) => step.zoneIndex === 6)) warnings.push(tr('Z6 est ouverte dans le profil : plafond conventionnel de 150 % FTP utilisé pour calculer la plage cible.'));
    if (mapped.steps.some((s) => s.kind === 'off' || s.kind === 'on' || s.kind === 'max')) {
      warnings.push(tr('Certains types d’intensité {label} sont représentés comme paliers dans l’éditeur.', { label: profile.label }));
    }
    const description = [
      mapped.description,
      ...warnings,
      mapped.steps.some((s) => s.zoneIndex !== undefined)
        ? ((options.ergMode ?? true) ? tr('Zones {label} converties en consignes ERG fixes (milieu de plage).', { label: profile.label }) : tr('Zones {label} conservées comme plages de puissance.', { label: profile.label }))
        : undefined,
    ].filter(Boolean).join('\n\n');

    // Re-read for each item: earlier saves in this same batch may have changed the library.
    const matches = options.library.list().filter((w) =>
      w.source?.provider === profile.provider && w.source.externalId === source.externalId);
    const id = stableWorkoutId(profile.idPrefix, source.externalId);
    const previous = matches.find((w) => w.id === id) ?? matches[0];
    const unchanged = previous?.id === id && previous.name === mapped.name &&
      (previous.description ?? '') === description &&
      JSON.stringify(previous.blocks) === JSON.stringify(blocks) &&
      previous.source?.scheduledAt === source.scheduledAt;

    if (!unchanged) {
      // Ce que le cycliste en a fait (faite, interrompue) reste, sauf si la plateforme l'a déplacée à un autre jour.
      const progress = previous && previous.source?.scheduledAt === source.scheduledAt ? previous.progress : undefined;
      options.library.save({ id, name: mapped.name, description, blocks, source, ...(progress ? { progress } : {}) });
      if (previous) result.updated++;
      else result.created++;
    } else {
      result.unchanged++;
    }

    // Remove legacy/random IDs and duplicate records so all devices converge to the stable ID.
    for (const duplicate of matches) {
      if (duplicate.id !== id) options.library.remove(duplicate.id);
    }
  }
  return result;
}
