import { describe, expect, it } from 'vitest';
import { Decoder, Stream } from '@garmin/fitsdk';
import { RideRecorder, type Recording, type SampleValues } from './recorder';
import { encodeActivity, fitFileName } from './fit-activity';

const T0 = Date.UTC(2026, 9, 27, 18, 0, 0);

/** Enregistre `seconds` secondes à 1 Hz avec les valeurs fournies par `values(i)`. */
function record(seconds: number, values: (i: number) => SampleValues, rec = new RideRecorder(), from = 0) {
  for (let i = from; i < from + seconds; i++) {
    rec.update(values(i), T0 + i * 1000);
    rec.tick(T0 + i * 1000);
  }
  return rec;
}

function decode(bytes: Uint8Array) {
  const stream = Stream.fromByteArray(Array.from(bytes));
  expect(Decoder.isFIT(stream)).toBe(true);
  const decoder = new Decoder(stream);
  expect(decoder.checkIntegrity()).toBe(true);
  const { messages, errors } = decoder.read();
  expect(errors).toEqual([]);
  return messages;
}

describe('RideRecorder', () => {
  it("ne démarre qu'avec une première donnée fraîche", () => {
    const rec = new RideRecorder();
    expect(rec.tick(T0)).toBeUndefined();
    expect(rec.state).toBe('idle');
    rec.update({ powerW: 200 }, T0 + 1000);
    expect(rec.tick(T0 + 1000)).toMatchObject({ powerW: 200 });
    expect(rec.state).toBe('recording');
  });

  it("n'enregistre rien tant que le cycliste n'a pas pédalé", () => {
    const rec = new RideRecorder();
    rec.update({ powerW: 0, cadenceRpm: 0, heartRateBpm: 90 }, T0);
    expect(rec.tick(T0)).toBeUndefined();
    rec.update({ powerW: 0 }, T0 + 1000);
    expect(rec.tick(T0 + 1000)).toBeUndefined();
    expect(rec.state).toBe('idle');
    rec.update({ cadenceRpm: 60 }, T0 + 2000);
    expect(rec.tick(T0 + 2000)).toMatchObject({ cadenceRpm: 60 });
    expect(rec.state).toBe('recording');
  });

  it('un seul échantillon par seconde, même si les ticks sont irréguliers', () => {
    const rec = new RideRecorder();
    rec.update({ powerW: 200 }, T0);
    for (const dt of [0, 300, 700, 1000, 1400, 2100]) rec.tick(T0 + dt);
    const out = rec.finish(T0 + 3000)!;
    const times = out.samples.map((s) => s.t);
    expect(new Set(times).size).toBe(times.length);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('omet les champs périmés au lieu de répéter une vieille valeur', () => {
    const rec = new RideRecorder(3000);
    rec.update({ powerW: 200, heartRateBpm: 140 }, T0);
    rec.tick(T0);
    rec.update({ powerW: 210 }, T0 + 4000); // la cardio n'est plus arrivée depuis 4 s
    const s = rec.tick(T0 + 4000)!;
    expect(s.powerW).toBe(210);
    expect(s.heartRateBpm).toBeUndefined();
  });

  it('ignore les valeurs non finies', () => {
    const rec = new RideRecorder();
    rec.update({ powerW: Number.NaN, cadenceRpm: 80 }, T0);
    expect(rec.tick(T0)).toEqual({ t: T0, cadenceRpm: 80 });
  });

  it('retire les pauses du temps de pédalage et ne prend aucun échantillon en pause', () => {
    const rec = new RideRecorder();
    record(10, () => ({ powerW: 200 }), rec, 0);
    rec.pause(T0 + 10_000);
    for (let i = 10; i < 20; i++) {
      rec.update({ powerW: 200 }, T0 + i * 1000);
      expect(rec.tick(T0 + i * 1000)).toBeUndefined();
    }
    expect(rec.state).toBe('paused');
    rec.resume(T0 + 20_000);
    record(10, () => ({ powerW: 200 }), rec, 20);
    const out = rec.finish(T0 + 30_000)!;
    expect(out.samples).toHaveLength(20);
    expect(out.elapsedS).toBe(30);
    expect(out.timerS).toBe(20);
    expect(out.pauses).toEqual([{ fromMs: T0 + 10_000, toMs: T0 + 20_000 }]);
  });

  it('referme une pause encore ouverte à la fin', () => {
    const rec = new RideRecorder();
    record(5, () => ({ powerW: 150 }), rec);
    rec.pause(T0 + 5000);
    const out = rec.finish(T0 + 5000)!;
    expect(out.pauses).toEqual([]); // pause sans durée dans la sortie : ignorée
    expect(out.timerS).toBe(5);
  });

  it('finish sans donnée renvoie undefined et remet à zéro', () => {
    const rec = new RideRecorder();
    expect(rec.finish(T0)).toBeUndefined();
    record(3, () => ({ powerW: 100 }), rec);
    rec.finish(T0 + 3000);
    expect(rec.state).toBe('idle');
    expect(rec.sampleCount).toBe(0);
  });
});

describe('RideRecorder, fin de séance', () => {
  it("fige la sortie sans arrêter l'enregistrement", () => {
    const rec = record(10, () => ({ powerW: 200 }));
    const cut = rec.snapshot(T0 + 10_000)!;
    record(5, () => ({ powerW: 0 }), rec, 10);
    expect(cut.samples).toHaveLength(10);
    expect(cut.endMs).toBe(T0 + 10_000);
    expect(cut.elapsedS).toBe(10);
    expect(rec.sampleCount).toBe(15);
    expect(rec.finish(T0 + 15_000)!.samples).toHaveLength(15);
  });

  it('referme dans l’instantané une pause en cours, sans la refermer dans l’enregistrement', () => {
    const rec = record(10, () => ({ powerW: 200 }));
    rec.pause(T0 + 5000);
    const cut = rec.snapshot(T0 + 20_000)!;
    expect(cut.pauses).toEqual([{ fromMs: T0 + 5000, toMs: T0 + 10_000 }]);
    expect(cut.timerS).toBe(5);
    expect(rec.state).toBe('paused');
  });

  it('voit une reprise : un arrêt, puis des secondes pédalées d’affilée', () => {
    const rec = record(10, () => ({ powerW: 200 })); // fin de séance à T0 + 10 s
    record(3, () => ({ powerW: 0, cadenceRpm: 0 }), rec, 10); // arrêt
    record(4, () => ({ powerW: 120, cadenceRpm: 85 }), rec, 13);
    expect(rec.resumedAfter(T0 + 10_000, 5)).toBe(false); // 4 s seulement
    record(1, () => ({ powerW: 120, cadenceRpm: 85 }), rec, 17);
    expect(rec.resumedAfter(T0 + 10_000, 5)).toBe(true);
  });

  it('ne voit pas de reprise sans arrêt : on mouline après la fin de la séance', () => {
    const rec = record(40, () => ({ powerW: 90, cadenceRpm: 70 }));
    expect(rec.resumedAfter(T0 + 10_000, 5)).toBe(false);
  });

  it('repart de zéro si le pédalage s’interrompt avant la fin du compte', () => {
    const rec = record(1, () => ({ powerW: 0 }));
    record(4, () => ({ powerW: 150 }), rec, 1);
    record(1, () => ({ cadenceRpm: 0, powerW: 0 }), rec, 5);
    record(4, () => ({ powerW: 150 }), rec, 6);
    expect(rec.resumedAfter(T0, 5)).toBe(false);
  });
});

describe('RideRecorder, trajet déplacé', () => {
  const at = (rec: RideRecorder, s: number, values: SampleValues) => {
    rec.update(values, T0 + s * 1000);
    return rec.tick(T0 + s * 1000)!;
  };

  it('marque le premier échantillon pris avec la position d’après, et lui seul', () => {
    const rec = new RideRecorder();
    at(rec, 0, { powerW: 200, distanceM: 0, altitudeM: 100 });
    rec.relocated();
    expect(at(rec, 1, { powerW: 200, distanceM: 10, altitudeM: 400 }).relocated).toBe(true);
    expect(at(rec, 2, { powerW: 200, distanceM: 20, altitudeM: 401 }).relocated).toBeUndefined();
  });

  it('un échantillon pris avant la position suivante n’emporte ni la marque ni l’ancienne altitude', () => {
    const rec = new RideRecorder();
    at(rec, 0, { powerW: 200, distanceM: 0, altitudeM: 100 });
    rec.relocated();
    const between = at(rec, 1, { powerW: 200 }); // la mesure du capteur arrive, pas encore la position
    expect(between.altitudeM).toBeUndefined();
    expect(between.relocated).toBeUndefined();
    expect(at(rec, 2, { distanceM: 10, altitudeM: 400 })).toMatchObject({ altitudeM: 400, relocated: true });
  });

  it('la remise à zéro oublie la marque', () => {
    const rec = new RideRecorder();
    at(rec, 0, { powerW: 200, altitudeM: 100 });
    rec.relocated();
    rec.finish(T0 + 1000);
    expect(at(rec, 2, { powerW: 200, altitudeM: 100 }).relocated).toBeUndefined();
  });
});

describe('FIT Activity', () => {
  it('ne compte pas le saut d’altitude d’un trajet déplacé, ni dans la session ni dans les tours', () => {
    const rec = record(10, (i) => ({ powerW: 100, distanceM: i * 10, altitudeM: 100 + i, stepIndex: 0 }));
    rec.relocated(); // le déplacement tombe sur un changement de tour
    record(10, (i) => ({ powerW: 100, distanceM: i * 10, altitudeM: 400 + i, stepIndex: 1 }), rec, 10);
    const m = decode(encodeActivity(rec.finish(T0 + 20_000)!));
    expect(m.sessionMesgs![0]!.totalAscent).toBe(18); // 9 m avant, 9 m après, pas les 300 m du saut
    expect(m.lapMesgs!.map((l) => l.totalAscent)).toEqual([9, 9]);
    expect(m.sessionMesgs![0]!.totalDistance).toBeCloseTo(190, 1);
  });

  it('produit un fichier valide qui se relit identique', () => {
    const rec = record(60, (i) => ({
      powerW: 200 + (i % 10),
      cadenceRpm: 85,
      heartRateBpm: 130 + Math.floor(i / 10),
      speedMs: 10,
      distanceM: i * 10,
      altitudeM: 100 + i * 0.5,
    }));
    const recording = rec.finish(T0 + 60_000)!;
    const m = decode(encodeActivity(recording));

    expect(m.fileIdMesgs?.[0]).toMatchObject({ type: 'activity', manufacturer: 'development' });
    expect(m.recordMesgs).toHaveLength(60);
    const r5 = m.recordMesgs![5]!;
    expect(r5).toMatchObject({ power: 205, cadence: 85, heartRate: 130, distance: 50 });
    expect(r5.enhancedSpeed).toBeCloseTo(10, 2);
    expect(r5.enhancedAltitude).toBeCloseTo(102.5, 0); // précision du format : 0,2 m
    expect((r5.timestamp as Date).getTime()).toBe(T0 + 5000);

    const session = m.sessionMesgs![0]!;
    expect(session).toMatchObject({
      sport: 'cycling',
      subSport: 'virtualActivity',
      totalElapsedTime: 60,
      totalTimerTime: 60,
      maxPower: 209,
      maxCadence: 85,
      numLaps: 1,
    });
    expect(session.avgPower).toBe(205); // 204,5 arrondi
    expect(session.totalDistance).toBeCloseTo(590, 1);
    expect(session.totalAscent).toBe(30); // 29,5 m, champ entier en mètres
    expect(session.totalWork).toBe(12_270); // somme des 60 puissances, 1 s chacune
    expect(m.lapMesgs).toHaveLength(1);
    expect(m.activityMesgs?.[0]).toMatchObject({ numSessions: 1, type: 'manual' });
  });

  it('écrit un tour par palier de séance, puis un pour ce qui suit la séance', () => {
    const rec = record(10, (i) => ({ powerW: 100, distanceM: i * 10, altitudeM: 100 + i, stepIndex: 0 }));
    record(20, (i) => ({ powerW: 300, distanceM: i * 10, altitudeM: 100 + i, stepIndex: 1 }), rec, 10);
    const recording = rec.finish(T0 + 30_000)!;
    // Après la séance, plus de palier : la dernière valeur périme.
    recording.samples.slice(25).forEach((s) => delete s.stepIndex);
    const m = decode(encodeActivity(recording));
    const laps = m.lapMesgs!;

    expect(laps.map((l) => l.totalTimerTime)).toEqual([10, 15, 5]);
    expect(laps.map((l) => l.avgPower)).toEqual([100, 300, 300]);
    expect(laps.map((l) => (l.startTime as Date).getTime())).toEqual([T0, T0 + 10_000, T0 + 25_000]);
    expect(laps.map((l) => l.messageIndex)).toEqual([0, 1, 2]);
    expect(laps.map((l) => l.lapTrigger)).toEqual(['time', 'time', 'sessionEnd']);
    const session = m.sessionMesgs![0]!;
    expect(session).toMatchObject({ numLaps: 3, totalTimerTime: 30 });
    expect(laps.reduce((sum, l) => sum + l.totalDistance!, 0)).toBeCloseTo(session.totalDistance!, 1);
    expect(laps.reduce((sum, l) => sum + l.totalAscent!, 0)).toBe(session.totalAscent);
    expect(laps.reduce((sum, l) => sum + l.totalWork!, 0)).toBe(session.totalWork);
  });

  it('ne fait pas un tour des secondes qui précèdent la consigne, au départ ou à la reprise', () => {
    const rec = record(20, () => ({ powerW: 200, stepIndex: 0 }));
    const recording = rec.finish(T0 + 20_000)!;
    for (const i of [0, 1, 10]) delete recording.samples[i]!.stepIndex;
    expect(decode(encodeActivity(recording)).lapMesgs).toHaveLength(1);
  });

  it('retire une pause du temps du tour où elle tombe', () => {
    const rec = record(10, () => ({ powerW: 200, stepIndex: 0 }));
    rec.pause(T0 + 10_000);
    rec.resume(T0 + 20_000);
    record(10, () => ({ powerW: 200, stepIndex: 0 }), rec, 20);
    record(10, () => ({ powerW: 200, stepIndex: 1 }), rec, 30);
    const laps = decode(encodeActivity(rec.finish(T0 + 40_000)!)).lapMesgs!;
    expect(laps.map((l) => l.totalElapsedTime)).toEqual([30, 10]);
    expect(laps.map((l) => l.totalTimerTime)).toEqual([20, 10]);
  });

  it('encadre la sortie par un évènement de début et de fin du chronomètre', () => {
    const recording = record(5, () => ({ powerW: 100 })).finish(T0 + 5000)!;
    const events = decode(encodeActivity(recording)).eventMesgs!;
    expect(events.map((e) => e.eventType)).toEqual(['start', 'stopAll']);
  });

  it('écrit les pauses comme des arrêts et reprises du chronomètre', () => {
    const rec = new RideRecorder();
    record(10, () => ({ powerW: 200 }), rec, 0);
    rec.pause(T0 + 10_000);
    rec.resume(T0 + 25_000);
    record(10, () => ({ powerW: 200 }), rec, 25);
    const m = decode(encodeActivity(rec.finish(T0 + 35_000)!));
    expect(m.eventMesgs!.map((e) => e.eventType)).toEqual(['start', 'stopAll', 'start', 'stopAll']);
    expect(m.recordMesgs).toHaveLength(20);
    const session = m.sessionMesgs![0]!;
    expect(session.totalElapsedTime).toBe(35);
    expect(session.totalTimerTime).toBe(20);
  });

  it("n'écrit pas les champs manquants et n'invente pas de résumé", () => {
    // Sortie sans cardio, sans cadence, sans distance : trainer à puissance seule.
    const recording = record(10, () => ({ powerW: 180 })).finish(T0 + 10_000)!;
    const m = decode(encodeActivity(recording));
    const r = m.recordMesgs![0]!;
    expect(r.power).toBe(180);
    expect(r.heartRate).toBeUndefined();
    expect(r.cadence).toBeUndefined();
    expect(r.distance).toBeUndefined();
    const s = m.sessionMesgs![0]!;
    expect(s.avgHeartRate).toBeUndefined();
    expect(s.totalDistance).toBeUndefined();
    expect(s.avgPower).toBe(180);
  });

  it('ne garde pas une fréquence cardiaque nulle (ceinture mal portée)', () => {
    const recording = record(5, () => ({ powerW: 150, heartRateBpm: 0 })).finish(T0 + 5000)!;
    const m = decode(encodeActivity(recording));
    expect(m.recordMesgs![0]!.heartRate).toBeUndefined();
  });

  it('borne les valeurs hors plage du format sans corrompre le fichier', () => {
    const recording = record(3, () => ({ powerW: 100_000, cadenceRpm: 900, speedMs: -3 })).finish(T0 + 3000)!;
    const m = decode(encodeActivity(recording));
    const r = m.recordMesgs![0]!;
    expect(r.power).toBe(65534);
    expect(r.cadence).toBe(254);
    expect(r.enhancedSpeed).toBe(0);
  });

  it('refuse une sortie vide', () => {
    const empty: Recording = { startMs: T0, endMs: T0, elapsedS: 0, timerS: 0, samples: [], pauses: [] };
    expect(() => encodeActivity(empty)).toThrow(RangeError);
  });

  it('tient une sortie de 2 h', () => {
    const rec = record(7200, (i) => ({ powerW: 180 + (i % 30), heartRateBpm: 140, distanceM: i * 9 }));
    const bytes = encodeActivity(rec.finish(T0 + 7_200_000)!);
    const m = decode(bytes);
    expect(m.recordMesgs).toHaveLength(7200);
    expect(bytes.length).toBeLessThan(300_000);
  });

  it('nomme le fichier sans caractère interdit', () => {
    expect(fitFileName(new Date(2026, 9, 27, 18, 5).getTime())).toBe('ma-moulinette-20261027-1805.fit');
  });
});

describe('course à pied', () => {
  it('démarre au premier pas, note la course dans la sortie', () => {
    const rec = new RideRecorder();
    rec.sport = 'run';
    record(3, () => ({ speedMs: 0, cadenceSpm: 0 }), rec);
    expect(rec.sampleCount).toBe(0);
    record(10, () => ({ speedMs: 3, cadenceSpm: 170, distanceM: 30 }), rec, 3);
    expect(rec.sampleCount).toBe(10);
    expect(rec.snapshot(T0 + 13_000)?.sport).toBe('run');
  });

  it('se juge reparti sur des pas, après un arrêt', () => {
    const rec = new RideRecorder();
    rec.sport = 'run';
    record(5, () => ({ cadenceSpm: 170 }), rec);
    record(3, () => ({ cadenceSpm: 0 }), rec, 5);
    record(6, () => ({ cadenceSpm: 168 }), rec, 8);
    expect(rec.resumedAfter(T0 + 5000, 5)).toBe(true);
  });

  it('encode une course virtuelle : foulées par minute, calories du modèle, sans puissance estimée', () => {
    const rec = new RideRecorder();
    rec.sport = 'run';
    record(60, (i) => ({ speedMs: 3, cadenceSpm: 171, distanceM: 3 * i, altitudeM: 100 + i * 0.1, energyKcal: i * 0.2, heartRateBpm: 150 }), rec);
    const m = decode(encodeActivity(rec.finish(T0 + 60_000)!));
    const session = m.sessionMesgs![0]!;
    expect(session.sport).toBe('running');
    expect(session.subSport).toBe('virtualActivity');
    expect(session.totalCalories).toBe(12);
    expect(session.avgCadence).toBe(86); // 85,5 foulées par minute, arrondies
    expect(session.avgPower).toBeUndefined();
    const r = m.recordMesgs![10]!;
    expect(r.cadence).toBe(85);
    expect(r.fractionalCadence).toBeCloseTo(0.5, 2);
    expect(r.enhancedSpeed).toBeCloseTo(3, 3);
    expect(r.power).toBeUndefined();
  });

  it('garde la puissance mesurée (Stryd)', () => {
    const rec = new RideRecorder();
    rec.sport = 'run';
    record(30, () => ({ speedMs: 3.5, cadenceSpm: 176, powerW: 260 }), rec);
    const session = decode(encodeActivity(rec.finish(T0 + 30_000)!)).sessionMesgs![0]!;
    expect(session.avgPower).toBe(260);
  });

  it('une sortie à vélo reste du cyclisme', () => {
    const rec = record(30, () => ({ powerW: 200, cadenceRpm: 90 }));
    const session = decode(encodeActivity(rec.finish(T0 + 30_000)!)).sessionMesgs![0]!;
    expect(session.sport).toBe('cycling');
    expect(session.avgCadence).toBe(90);
  });
});

describe('trace GPS', () => {
  const semicircles = (deg: number) => Math.round((deg * 2 ** 31) / 180);
  const here = { latitudeDeg: 34.0833, longitudeDeg: -30.25 };

  it('écrit la position de chaque échantillon dans le FIT', () => {
    const rec = record(3, (i) => ({ powerW: 200, latitudeDeg: here.latitudeDeg + i * 0.0001, longitudeDeg: here.longitudeDeg }));
    const records = decode(encodeActivity(rec.finish(T0 + 3000)!)).recordMesgs!;
    expect(records.map((r) => r.positionLat)).toEqual([0, 1, 2].map((i) => semicircles(here.latitudeDeg + i * 0.0001)));
    expect(records.map((r) => r.positionLong)).toEqual([0, 1, 2].map(() => semicircles(here.longitudeDeg)));
  });

  it('sans position connue, n’en invente pas', () => {
    const rec = record(2, () => ({ powerW: 200 }));
    const [first] = decode(encodeActivity(rec.finish(T0 + 2000)!)).recordMesgs!;
    expect(first!.positionLat).toBeUndefined();
    expect(first!.positionLong).toBeUndefined();
  });

  it('après un trajet déplacé, ne répète pas l’ancienne position', () => {
    const rec = record(1, () => ({ powerW: 200, ...here }));
    rec.relocated();
    rec.update({ powerW: 200 }, T0 + 1000);
    const between = rec.tick(T0 + 1000)!;
    expect(between.latitudeDeg).toBeUndefined();
    expect(between.longitudeDeg).toBeUndefined();
  });
});
