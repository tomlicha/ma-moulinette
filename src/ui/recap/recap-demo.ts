import type { Recording, Sample } from '../../infra/export/recorder';
import type { StravaOutcome, StravaReadiness } from '../../app/ride-export';
import { targetWatts, type Workout } from '../../domain/workout/model';
import { RunCalibrator } from '../../app/run-calibrator';
import { setupRecap } from './recap';
import { summarize, summarizeRun } from './recap-model';

/**
 * Aperçu du récapitulatif sans rouler, en développement seulement : `?recap` (séance, Strava connecté),
 * `?recap=libre` (sortie libre), `?recap=connexion` (Strava à connecter), `?recap=echec` (envoi refusé),
 * `?recap=aucun` (pas de relais Strava), `?recap=course` (course à pied), `?recap=pedale` (le cycliste pédale encore),
 * `?recap=suite` (la suite d'une sortie déjà envoyée),
 * `?recap=carnets` et `?recap=carnets-pedale` (intervals.icu et Nolio reliés en plus de Strava). L'envoi est simulé : rien ne part chez Strava.
 */
export function showRecapDemo(host: HTMLElement, mode: string, workout: Workout, ftpW: number, place: string) {
  const run = mode === 'course';
  const free = mode === 'libre' || run;
  const rec = run ? demoRun() : demoRecording(free ? undefined : workout, ftpW);
  const strava: StravaReadiness = mode === 'connexion' ? 'login' : mode === 'aucun' ? 'none' : 'ready';
  const dialog = document.createElement('dialog');
  host.append(dialog);
  const name = `Ma Moulinette - ${free ? place : workout.name}`;
  let factor = 1;
  const calibrator = new RunCalibrator({
    settings: { runCalibration: () => factor, save: (_, v) => void (factor = v ?? 1) },
    journal: { record: () => {} },
    recording: {
      current: () => rec,
      scaleDistance: (ratio) => rec.samples.forEach((s) => {
        if (s.distanceM !== undefined) s.distanceM *= ratio;
        if (s.speedMs !== undefined) s.speedMs *= ratio;
      }),
    },
    log: () => {},
  });
  const recap = setupRecap(dialog, {
    send: (n) =>
      new Promise<StravaOutcome>((resolve) =>
        setTimeout(
          () =>
            resolve(
              mode === 'echec'
                ? { ok: false, message: 'échec (relais injoignable : Failed to fetch), la sortie est gardée en mémoire', kept: true, login: false }
                : { ok: true, name: n, activityUrl: 'https://www.strava.com/' },
            ),
          1200,
        ),
      ),
    pedaling: () => mode.endsWith('pedale'),
    downloadFit: () => {},
    exportGarmin: () => {},
    onContinue: () => {},
    // Étalonnage simulé : le coefficient reste en mémoire de la page, rien n'est gardé dans le profil.
    calibrate: (km) => {
      const out = calibrator.apply(km);
      return out.ok ? { ok: true, factor: out.factor, summary: summarizeRun(rec, { thresholdPaceSPerKm: 300 }) } : out;
    },
    onFinish: () => {},
    sendToPlan: () => {},
    toggleArchive: () => {},
  });
  recap.show({
    summary: run ? summarizeRun(rec, { thresholdPaceSPerKm: 300 }) : summarize(rec, { ftpW, ...(free ? {} : { workout }) }),
    eyebrow: run ? 'Course terminée' : free ? 'Sortie terminée' : 'Séance terminée',
    title: free ? place : workout.name,
    place,
    startMs: rec.startMs,
    defaultName: name,
    strava,
    rideRunning: !free,
    followUp: mode === 'suite',
    ...(mode.startsWith('carnets') ? { platforms: ['intervals', 'nolio'] } : {}),
  });
}

/** Course inventée, déterministe : 40 min, échauffement, trois accélérations, retour au calme ; un arrêt de 30 s. */
function demoRun(): Recording {
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
  const start = Date.now() - 2_700_000;
  const samples: Sample[] = [];
  let dist = 0;
  let kcal = 0;
  for (let i = 0; i < 2400; i++) {
    const surge = i > 900 && i < 1800 && Math.floor((i - 900) / 150) % 2 === 0;
    const still = i >= 1200 && i < 1230;
    const v = still ? 0 : (i < 300 ? 2.6 : i > 2100 ? 2.4 : surge ? 3.9 : 3.15) + rnd() * 0.08;
    dist += v;
    kcal += (3.6 * 70 * v) / 4184;
    samples.push({
      t: start + i * 1000,
      speedMs: v,
      cadenceSpm: still ? 0 : Math.round(158 + v * 6 + rnd() * 3),
      heartRateBpm: Math.round(120 + v * 12 + Math.min(10, i / 240)),
      distanceM: dist,
      altitudeM: 120 + 6 * Math.sin(i / 300),
      energyKcal: kcal,
    });
  }
  return { sport: 'run', startMs: start, endMs: start + samples.length * 1000, elapsedS: samples.length, timerS: samples.length, samples, pauses: [] };
}

/** Sortie inventée, déterministe : la consigne de la séance (ou une sortie vallonnée) avec un peu de bruit. */
function demoRecording(workout: Workout | undefined, ftpW: number): Recording {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
  const start = Date.now() - 3_600_000;
  const samples: Sample[] = [];
  let noise = 0;
  let dist = 0;
  const push = (targetW: number | undefined, stepIndex: number | undefined, base: number, stepT: number) => {
    noise = noise * 0.85 + rnd() * 9;
    const p = Math.max(0, Math.round(base + noise + (stepT < 6 && targetW !== undefined && targetW > 0.8 * ftpW ? 20 - stepT * 3 : 0)));
    const i = samples.length;
    dist += 8 + p / 60;
    samples.push({
      t: start + i * 1000,
      powerW: p,
      cadenceRpm: 86 + Math.round(rnd() * 6),
      heartRateBpm: Math.round(118 + (p / ftpW) * 40 + Math.min(12, i / 300)),
      distanceM: dist,
      altitudeM: 120 + 18 * Math.sin(i / 400),
      ...(targetW !== undefined ? { targetW } : {}),
      ...(stepIndex !== undefined ? { stepIndex } : {}),
    });
  };
  if (workout) {
    workout.steps.forEach((s, k) => {
      for (let t = 0; t < s.durationS; t++) {
        const tg = targetWatts(s, t, ftpW);
        push(tg, k, tg ?? 0.6 * ftpW, t);
      }
    });
  } else {
    for (let t = 0; t < 3000; t++) push(undefined, undefined, ftpW * (0.68 + 0.22 * Math.sin(t / 240) ** 3), t);
  }
  const endMs = start + samples.length * 1000;
  return { startMs: start, endMs, elapsedS: samples.length, timerS: samples.length, samples, pauses: [] };
}
