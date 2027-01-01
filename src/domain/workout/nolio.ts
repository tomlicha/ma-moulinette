import { tr } from '../../shared/i18n/tr';
import { groupRepeats } from './group-repeats';
import type { Workout, WorkoutStep } from './model';

/**
 * Séance au format structuré de l'API v2 de Nolio (`workout` : étapes et répétitions). Pure : elle ne sait rien du réseau.
 * Ce qui ne passe pas est dit dans `notes`, pour que le cycliste le voie avant l'envoi. Les pourcentages de FTP sont
 * appliqués par Nolio à la FTP qui y est réglée, pas à celle de l'application. Spécification : docs/integrations/nolio.md.
 */

export const NOLIO_MAX_STEPS = 300;

export class NolioConversionError extends Error {}

export type NolioTarget =
  | { type: 'metric'; metric: 'FTP'; percent: number; percent_max?: number }
  | { type: 'raw'; value: number; value_max?: number; unit: 'W' | 'rpm' }
  | { type: 'no_target' };

export type NolioIntensity = 'warmup' | 'work' | 'rest' | 'cooldown' | 'ramp_up' | 'ramp_down' | 'max_effort' | 'freeride';

export type NolioNode =
  | { kind: 'step'; duration: { value: number; unit: 's' }; targets: NolioTarget[]; intensity?: NolioIntensity }
  | { kind: 'repeat'; times: number; steps: NolioNode[] };

export interface NolioWorkout { workout: NolioNode[]; notes: string[] }

function powerTarget(s: WorkoutStep): NolioTarget {
  const t = s.target;
  if (t.kind === 'free') return { type: 'no_target' };
  const scale = t.kind === 'ftp' ? 100 : 1;
  const a = Math.round(t.from * scale);
  const b = Math.round(t.to * scale);
  // Une rampe descendante garde ses deux bornes dans l'ordre croissant : c'est `ramp_down` qui en dit le sens.
  const low = Math.min(a, b);
  const high = Math.max(a, b);
  if (t.kind === 'ftp') return { type: 'metric', metric: 'FTP', percent: low, ...(high > low ? { percent_max: high } : {}) };
  return { type: 'raw', value: low, ...(high > low ? { value_max: high } : {}), unit: 'W' };
}

function intensityOf(s: WorkoutStep): NolioIntensity {
  if (s.kind === 'max') return 'max_effort';
  if (s.target.kind === 'free') return 'freeride';
  if (!s.targetRange && s.target.from !== s.target.to) return s.target.to > s.target.from ? 'ramp_up' : 'ramp_down';
  if (s.kind === 'warmup') return 'warmup';
  if (s.kind === 'cooldown') return 'cooldown';
  return s.kind === 'off' ? 'rest' : 'work';
}

function stepNode(s: WorkoutStep): NolioNode {
  const cadence: NolioTarget | undefined = s.cadenceRpm === undefined ? undefined : {
    type: 'raw', value: Math.round(s.cadenceRpm), unit: 'rpm',
    ...(s.cadenceRpmTo !== undefined && s.cadenceRpmTo > s.cadenceRpm ? { value_max: Math.round(s.cadenceRpmTo) } : {}),
  };
  return {
    kind: 'step',
    duration: { value: Math.max(1, Math.round(s.durationS)), unit: 's' },
    targets: [s.kind === 'max' ? { type: 'no_target' } : powerTarget(s), ...(cadence ? [cadence] : [])],
    intensity: intensityOf(s),
  };
}

export function toNolioWorkout(workout: Workout): NolioWorkout {
  if (!workout.steps.length) throw new NolioConversionError(tr('La séance n’a aucune étape.'));
  if (workout.steps.length > NOLIO_MAX_STEPS) throw new NolioConversionError(tr('La séance a plus de {NOLIO_MAX_STEPS} étapes : Nolio ne la prendrait pas.', { NOLIO_MAX_STEPS }));
  const notes: string[] = [];
  if (workout.steps.some((s) => s.target.kind === 'ftp')) notes.push(tr('Les pourcentages de FTP suivent la FTP réglée dans Nolio.'));
  if (workout.steps.some((s) => s.kind === 'max')) notes.push(tr('Les efforts maximaux partent sans consigne de puissance.'));
  if (workout.messages.length) notes.push(tr('Les messages texte de la séance ne sont pas envoyés.'));
  const nodes = groupRepeats(workout.steps).flatMap((g): NolioNode[] =>
    g.reps > 1 ? [{ kind: 'repeat', times: g.reps, steps: g.steps.map(stepNode) }] : g.steps.map(stepNode));
  return { workout: nodes, notes };
}
