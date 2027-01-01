import { tr } from '../shared/i18n/tr';
import { blocksToWorkout } from '../domain/workout/blocks';
import type { SavedWorkout, WorkoutLibrary } from '../domain/workout/library';
import { localDay } from '../domain/workout/plan-return';
import { agenda, dayMark, listed, scheduleOf, type DayMark } from '../domain/workout/schedule';
import { capital, shortDay } from '../domain/workout/schedule-labels';
import type { Sport, Workout } from '../domain/workout/model';
import { parseWorkout } from '../domain/workout/runner';
import { SAMPLE_WORKOUTS, samplesFor } from '../domain/workout/samples';

/** Une séance proposée au choix : `value` est `lib:<id>` (séance du coureur) ou `sample:<id>` (modèle livré). */
export interface WorkoutChoice {
  value: string;
  label: string;
  /** Séance planifiée : « Aujourd’hui », « Sam. 5 déc. », « En retard · mar. 1er déc. ». */
  when?: string;
  /** Séance planifiée : la pastille de date de sa ligne. */
  mark?: DayMark;
}

export interface WorkoutCatalogDeps {
  library: Pick<WorkoutLibrary, 'get' | 'list'>;
  log: (message: string) => void;
  /** Le jour d'aujourd'hui, « AAAA-MM-JJ ». */
  today?: () => string;
}

function whenOf(w: SavedWorkout, today: string): string | undefined {
  const s = scheduleOf(w, today);
  if (s.kind === 'today') return tr('Aujourd’hui');
  if (s.kind === 'upcoming') return capital(shortDay(s.day));
  if (s.kind === 'late') return tr('En retard · {day}', { day: shortDay(s.day) });
  return undefined;
}

/**
 * Les séances qu'on peut choisir pour rouler : celles du coureur et les modèles livrés, et la séance que désigne un choix.
 * Une seule responsabilité : savoir ce qui existe et le retrouver. Il ne dessine pas la liste et ne retient pas le choix.
 */
export class WorkoutCatalog {
  constructor(private readonly d: WorkoutCatalogDeps) {}

  /**
   * Les séances du coureur, puis les modèles ; avec `sport`, seulement celles de ce sport (vélo : sans sport noté). Des
   * séances planifiées, seules celles à faire sont proposées (schedule.ts) ; `keep` reste proposée même archivée, quand le
   * cycliste l'a choisie pour la refaire.
   */
  choices(sport?: Sport, keep?: string): { mine: WorkoutChoice[]; samples: WorkoutChoice[] } {
    const today = this.d.today?.() ?? localDay(Date.now());
    const all = this.d.library.list().filter((w) => sport === undefined || (w.sport ?? 'ride') === sport);
    const mine = listed(agenda(all, today));
    const kept = all.find((w) => `lib:${w.id}` === keep);
    if (kept && !mine.includes(kept)) mine.unshift(kept);
    const samples = sport === undefined ? SAMPLE_WORKOUTS : samplesFor(sport);
    return {
      mine: mine.map((w) => {
        const when = whenOf(w, today);
        const mark = dayMark(w, today);
        return { value: `lib:${w.id}`, label: w.name, ...(when ? { when } : {}), ...(mark ? { mark } : {}) };
      }),
      samples: samples.map((s) => ({ value: `sample:${s.id}`, label: parseWorkout(s.fileName, s.text).name })),
    };
  }

  /** La séance désignée par ce choix ; `undefined` si elle n'existe plus ou si le modèle est illisible. */
  resolve(value: string): Workout | undefined {
    const [kind, id] = value.split(':');
    if (kind === 'lib') {
      const saved = this.d.library.get(id ?? '');
      return saved && blocksToWorkout(saved.name, saved.description, saved.blocks, saved.sport);
    }
    const sample = SAMPLE_WORKOUTS.find((s) => s.id === id);
    if (!sample) return undefined;
    try {
      return parseWorkout(sample.fileName, sample.text);
    } catch (e) {
      this.d.log(`séance illisible (${sample.fileName}) : ${e instanceof Error ? e.message : e}`);
      return undefined;
    }
  }
}
