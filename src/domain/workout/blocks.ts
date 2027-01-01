import { tr } from '../../shared/i18n/tr';
import { targetWatts, totalDurationS, type Sport, type Workout, type WorkoutStep } from './model';
import { runDurationS } from './scale';

/**
 * Bloc tel que l'éditeur le manipule, avant dépliage : un bloc d'intervalles reste un seul bloc avec son nombre
 * de répétitions. Les puissances sont des fractions de FTP (0,9 = 90 %), comme dans les fichiers .zwo ; en course à
 * pied, des fractions de la vitesse au seuil.
 *
 * Course à pied : un palier (`distanceM`), l'effort (`onM`) ou la récupération (`offM`) d'un intervalle peuvent se courir
 * à la distance. Leur durée (`durationS`, `onS`, `offS`) reste renseignée : c'est l'estimation à l'allure visée, tenue à
 * jour par `syncRunDurations`, qui sert au profil et aux décomptes.
 */
export type EditorBlock =
  | { type: 'warmup' | 'cooldown' | 'ramp'; durationS: number; from: number; to: number; cadenceRpm?: number; cadenceRpmTo?: number }
  | { type: 'steady'; durationS: number; power: number; powerTo?: number; cadenceRpm?: number; cadenceRpmTo?: number; distanceM?: number }
  | {
      type: 'intervals';
      repeat: number;
      onS: number;
      offS: number;
      onPower: number;
      offPower: number;
      cadenceRpm?: number;
      restCadenceRpm?: number;
      onM?: number;
      offM?: number;
    }
  | { type: 'free'; durationS: number };

export type BlockType = EditorBlock['type'];

export const BLOCK_LABEL: Record<BlockType, string> = {
  warmup: tr('Échauffement'),
  steady: tr('Palier'),
  intervals: tr('Intervalles'),
  ramp: tr('Rampe'),
  cooldown: tr('Retour au calme'),
  free: tr('Libre'),
};

/** Bloc par défaut proposé à l'ajout : des valeurs raisonnables qu'on ajuste ensuite. */
export function defaultBlock(type: BlockType): EditorBlock {
  switch (type) {
    case 'warmup':
      return { type, durationS: 600, from: 0.45, to: 0.75 };
    case 'cooldown':
      return { type, durationS: 300, from: 0.65, to: 0.4 };
    case 'ramp':
      return { type, durationS: 300, from: 0.6, to: 1.0 };
    case 'steady':
      return { type, durationS: 300, power: 0.85 };
    case 'intervals':
      return { type, repeat: 5, onS: 60, offS: 60, onPower: 1.1, offPower: 0.55 };
    case 'free':
      return { type, durationS: 300 };
  }
}

export const blockDurationS = (b: EditorBlock) => (b.type === 'intervals' ? b.repeat * (b.onS + b.offS) : b.durationS);

const ftp = (from: number, to = from) => ({ kind: 'ftp' as const, from, to });
const dist = (m: number | undefined) => (m === undefined ? {} : { distanceM: m });

/** Distance d'une partie courue à la distance, en m : de 50 m à 100 km. */
export const DISTANCE_LIMITS_M = { min: 50, max: 100_000 } as const;
/** Intensité d'un palier de course, en part de la vitesse au seuil : de 30 % (marche) à 200 %. */
export const RUN_FRACTION_LIMITS = { min: 0.3, max: 2 } as const;

/**
 * Course à pied : recalcule la durée des parties courues à la distance d'après leur allure (une fraction de la vitesse au
 * seuil `thresholdPaceSPerKm`). Les blocs inchangés sont rendus tels quels (mêmes objets).
 */
export function syncRunDurations(blocks: EditorBlock[], thresholdPaceSPerKm: number): EditorBlock[] {
  const est = (m: number, f: number) => runDurationS(m, f, thresholdPaceSPerKm);
  return blocks.map((b) => {
    if (b.type === 'steady' && b.distanceM !== undefined) {
      const d = est(b.distanceM, b.powerTo === undefined ? b.power : (b.power + b.powerTo) / 2);
      return d === b.durationS ? b : { ...b, durationS: d };
    }
    if (b.type === 'intervals' && (b.onM !== undefined || b.offM !== undefined)) {
      const onS = b.onM === undefined ? b.onS : est(b.onM, b.onPower);
      const offS = b.offM === undefined ? b.offS : est(b.offM, b.offPower);
      return onS === b.onS && offS === b.offS ? b : { ...b, onS, offS };
    }
    return b;
  });
}

export function blockSteps(b: EditorBlock): WorkoutStep[] {
  switch (b.type) {
    case 'warmup':
    case 'cooldown':
    case 'ramp':
      return [{ kind: b.type, durationS: b.durationS, target: ftp(b.from, b.to), cadenceRpm: b.cadenceRpm, cadenceRpmTo: b.cadenceRpmTo }];
    case 'steady':
      return [{ kind: 'steady', durationS: b.durationS, target: ftp(b.power, b.powerTo ?? b.power), ...(b.powerTo !== undefined ? { targetRange: true } : {}), cadenceRpm: b.cadenceRpm, cadenceRpmTo: b.cadenceRpmTo, ...dist(b.distanceM) }];
    case 'intervals':
      return Array.from({ length: b.repeat }, () => [
        { kind: 'on' as const, durationS: b.onS, target: ftp(b.onPower), cadenceRpm: b.cadenceRpm, ...dist(b.onM) },
        { kind: 'off' as const, durationS: b.offS, target: ftp(b.offPower), cadenceRpm: b.restCadenceRpm, ...dist(b.offM) },
      ]).flat();
    case 'free':
      return [{ kind: 'free', durationS: b.durationS, target: { kind: 'free' } }];
  }
}

export function blocksToWorkout(name: string, description: string | undefined, blocks: EditorBlock[], sport?: Sport): Workout {
  return {
    name: name.trim() || tr('Séance sans nom'),
    description: description?.trim() || undefined,
    ...(sport === 'run' ? { sport } : {}),
    steps: blocks.flatMap(blockSteps),
    messages: [],
    warnings: [],
  };
}

/** Problèmes qui empêchent d'enregistrer : chaque message cite le bloc concerné (numérotés à partir de 1). */
export function validateBlocks(blocks: EditorBlock[], sport?: Sport): string[] {
  const errors: string[] = [];
  if (!blocks.length) errors.push(tr('La séance ne contient aucun bloc.'));
  blocks.forEach((b, i) => {
    const at = tr('Bloc {n} ({n2})', { n: i + 1, n2: BLOCK_LABEL[b.type] });
    const durations = b.type === 'intervals' ? [b.onS, b.offS] : [b.durationS];
    if (durations.some((d) => !Number.isFinite(d) || d < 1)) errors.push(tr('{at} : durée d\'au moins 1 s attendue.', { at }));
    if (b.type === 'intervals' && (!Number.isInteger(b.repeat) || b.repeat < 1)) errors.push(tr('{at} : nombre de répétitions entier attendu.', { at }));
    if (b.type === 'steady' && b.powerTo !== undefined && b.powerTo < b.power) errors.push(tr('{at} : la borne maximale doit être supérieure ou égale à la borne minimale.', { at }));
    const powers = b.type === 'intervals' ? [b.onPower, b.offPower] : b.type === 'steady' ? [b.power, ...(b.powerTo === undefined ? [] : [b.powerTo])] : b.type === 'free' ? [] : [b.from, b.to];
    const allowZero = b.type === 'steady';
    if (sport === 'run') {
      const { min, max } = RUN_FRACTION_LIMITS;
      if (powers.some((p) => !Number.isFinite(p) || p < min || p > max)) errors.push(tr('{at} : allure entre {n} et {n2} % de l’allure au seuil attendue.', { at, n: min * 100, n2: max * 100 }));
      const distances = b.type === 'steady' ? [b.distanceM] : b.type === 'intervals' ? [b.onM, b.offM] : [];
      if (distances.some((m) => m !== undefined && (!Number.isFinite(m) || m < DISTANCE_LIMITS_M.min || m > DISTANCE_LIMITS_M.max))) {
        errors.push(tr('{at} : distance entre {min} m et {n} km attendue.', { at, min: DISTANCE_LIMITS_M.min, n: DISTANCE_LIMITS_M.max / 1000 }));
      }
    } else if (powers.some((p) => !Number.isFinite(p) || (allowZero ? p < 0 : p <= 0) || p > 3)) errors.push(tr('{at} : puissance entre 1 et 300 % de la FTP attendue.', { at }));
  });
  return errors;
}

export interface WorkoutStats {
  durationS: number;
  /** Puissance moyenne visée, en W (les paliers libres comptés à 50 % de la FTP). */
  avgW: number;
  /** Intensité relative à la FTP, à partir d'une puissance « normalisée » approchée seconde par seconde. */
  intensity: number;
  /** Charge estimée : durée en heures × intensité² × 100. Une heure à la FTP vaut 100. */
  load: number;
}

/** Statistiques estimées sur la consigne, seconde par seconde : un ordre de grandeur, pas une mesure. */
export function workoutStats(w: Workout, ftpW: number): WorkoutStats {
  let sum = 0;
  let sum4 = 0;
  let n = 0;
  for (const s of w.steps) {
    for (let t = 0; t < s.durationS; t++) {
      const p = targetWatts(s, t + 0.5, ftpW) ?? 0.5 * ftpW;
      sum += p;
      sum4 += p ** 4;
      n++;
    }
  }
  const durationS = totalDurationS(w);
  if (!n || ftpW <= 0) return { durationS, avgW: 0, intensity: 0, load: 0 };
  const intensity = Math.pow(sum4 / n, 0.25) / ftpW;
  return { durationS, avgW: Math.round(sum / n), intensity: +intensity.toFixed(2), load: Math.round((durationS / 3600) * intensity ** 2 * 100) };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r = (x: number) => String(+x.toFixed(3));

/**
 * Écrit la séance au format .zwo, lisible par Zwift et par notre propre lecteur. Une séance de course porte
 * `<sportType>run</sportType>` ; une partie courue à la distance garde sa durée estimée (`Duration`, ce que lit Zwift)
 * et sa distance (`Distance`, `OnDistance`, `OffDistance`, que relit notre lecteur).
 */
export function toZwo(name: string, description: string | undefined, blocks: EditorBlock[], sport?: Sport): string {
  const cad = (c?: number, attr = 'Cadence') => (c ? ` ${attr}="${Math.round(c)}"` : '');
  const m = (v: number | undefined, attr: string) => (v === undefined ? '' : ` ${attr}="${Math.round(v)}"`);
  const body = blocks.map((b) => {
    switch (b.type) {
      case 'warmup':
      case 'cooldown':
      case 'ramp': {
        const tag = { warmup: 'Warmup', cooldown: 'Cooldown', ramp: 'Ramp' }[b.type];
        return `    <${tag} Duration="${Math.round(b.durationS)}" PowerLow="${r(b.from)}" PowerHigh="${r(b.to)}"${cad(b.cadenceRpm)}/>`;
      }
      case 'steady':
        return b.powerTo === undefined
          ? `    <SteadyState Duration="${Math.round(b.durationS)}" Power="${r(b.power)}"${m(b.distanceM, 'Distance')}${cad(b.cadenceRpm)}/>`
          : `    <Ramp Duration="${Math.round(b.durationS)}" PowerLow="${r(b.power)}" PowerHigh="${r(b.powerTo)}"${m(b.distanceM, 'Distance')}${cad(b.cadenceRpm)}/>`;
      case 'intervals':
        return (
          `    <IntervalsT Repeat="${b.repeat}" OnDuration="${Math.round(b.onS)}" OffDuration="${Math.round(b.offS)}"` +
          ` OnPower="${r(b.onPower)}" OffPower="${r(b.offPower)}"${m(b.onM, 'OnDistance')}${m(b.offM, 'OffDistance')}${cad(b.cadenceRpm)}${cad(b.restCadenceRpm, 'CadenceResting')}/>`
        );
      case 'free':
        return `    <FreeRide Duration="${Math.round(b.durationS)}" FlatRoad="1"/>`;
    }
  });
  return [
    '<workout_file>',
    '  <author>Ma Moulinette</author>',
    `  <name>${esc(name.trim() || tr('Séance sans nom'))}</name>`,
    `  <description>${esc(description?.trim() ?? '')}</description>`,
    `  <sportType>${sport === 'run' ? 'run' : 'bike'}</sportType>`,
    '  <workout>',
    ...body,
    '  </workout>',
    '</workout_file>',
    '',
  ].join('\n');
}

const sameTarget = (a: WorkoutStep, b: WorkoutStep) =>
  a.durationS === b.durationS && a.distanceM === b.distanceM && a.cadenceRpm === b.cadenceRpm && a.cadenceRpmTo === b.cadenceRpmTo && JSON.stringify(a.target) === JSON.stringify(b.target);

/**
 * Reconstitue des blocs éditables à partir d'une séance lue dans un fichier. Les paires effort/récupération
 * identiques et consécutives redeviennent un bloc d'intervalles ; les consignes en watts (.erg) sont converties
 * en fraction de la FTP donnée.
 */
export function workoutToBlocks(w: Workout, ftpW: number): { blocks: EditorBlock[]; warnings: string[] } {
  const warnings: string[] = [];
  let converted = false;
  const frac = (s: WorkoutStep): [number, number] | undefined => {
    const t = s.target;
    if (t.kind === 'free') return undefined;
    if (t.kind === 'watts') {
      converted = true;
      return [+(t.from / ftpW).toFixed(3), +(t.to / ftpW).toFixed(3)];
    }
    return [t.from, t.to];
  };

  const blocks: EditorBlock[] = [];
  const steps = w.steps;
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i]!;
    const next = steps[i + 1];
    if (s.kind === 'on' && next?.kind === 'off') {
      let repeat = 1;
      while (steps[i + 2 * repeat] && steps[i + 2 * repeat + 1] && sameTarget(steps[i + 2 * repeat]!, s) && sameTarget(steps[i + 2 * repeat + 1]!, next)) {
        repeat++;
      }
      const on = frac(s);
      const off = frac(next);
      if (on && off && on[0] === on[1] && off[0] === off[1]) {
        blocks.push({
          type: 'intervals', repeat, onS: s.durationS, offS: next.durationS, onPower: on[0], offPower: off[0], cadenceRpm: s.cadenceRpm, restCadenceRpm: next.cadenceRpm,
          ...(s.distanceM !== undefined ? { onM: s.distanceM } : {}),
          ...(next.distanceM !== undefined ? { offM: next.distanceM } : {}),
        });
        i += 2 * repeat - 1;
        continue;
      }
    }
    const p = frac(s);
    if (!p) {
      if (s.kind === 'max') warnings.push(tr('Effort maximal converti en bloc libre.'));
      blocks.push({ type: 'free', durationS: s.durationS });
    } else if (s.kind === 'warmup' || s.kind === 'cooldown') {
      blocks.push({ type: s.kind, durationS: s.durationS, from: p[0], to: p[1], cadenceRpm: s.cadenceRpm, cadenceRpmTo: s.cadenceRpmTo });
    } else if (s.targetRange) {
      blocks.push({ type: 'steady', durationS: s.durationS, power: p[0], powerTo: p[1], cadenceRpm: s.cadenceRpm, cadenceRpmTo: s.cadenceRpmTo, ...dist(s.distanceM) });
    } else if (p[0] === p[1]) {
      blocks.push({ type: 'steady', durationS: s.durationS, power: p[0], cadenceRpm: s.cadenceRpm, cadenceRpmTo: s.cadenceRpmTo, ...dist(s.distanceM) });
    } else {
      blocks.push({ type: 'ramp', durationS: s.durationS, from: p[0], to: p[1], cadenceRpm: s.cadenceRpm });
    }
  }
  if (converted) warnings.push(tr('Consignes en watts converties en % de FTP sur la base de {ftpW} W.', { ftpW }));
  if (w.messages.length) warnings.push(tr('Les messages de la séance ne sont pas encore éditables : ils ne sont pas repris.'));
  return { blocks, warnings };
}
