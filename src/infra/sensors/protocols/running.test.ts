import { describe, expect, it } from 'vitest';
import { decodeInclinationRange, decodeRsc, decodeTreadmillData, decodeTreadmillFeature, rscStatusSupported, stepCadence } from './running';
import { encodeTargetInclination } from './control-point';
import { decodeWalkingPadStatus, StepRate, WALKINGPAD_ASK_STATS } from './walkingpad';

const u8 = (...n: number[]) => Uint8Array.from(n);

describe('FTMS Treadmill Data', () => {
  it('décode vitesse, distance et inclinaison', () => {
    // flags 0x000C : distance (bit 2) + inclinaison et angle (bit 3), vitesse présente (bit 0 à 0)
    const m = decodeTreadmillData(u8(0x0c, 0x00, 0xe8, 0x03, 0xd2, 0x04, 0x00, 0x19, 0x00, 0x00, 0x00));
    expect(m).toEqual({ speedKmh: 10, distanceM: 1234, inclinePct: 2.5 });
  });

  it('lit une inclinaison négative et ignore « non disponible »', () => {
    expect(decodeTreadmillData(u8(0x08, 0x00, 0x00, 0x00, 0xf1, 0xff, 0, 0)).inclinePct).toBe(-1.5);
    expect(decodeTreadmillData(u8(0x08, 0x00, 0x00, 0x00, 0xff, 0x7f, 0, 0)).inclinePct).toBeUndefined();
  });

  it('saute allure, allure moyenne et énergie pour atteindre le cardio', () => {
    const m = decodeTreadmillData(u8(0xe0, 0x01, 0x20, 0x03, 0x05, 0x05, 1, 0, 2, 0, 3, 150));
    expect(m).toEqual({ speedKmh: 8, heartRateBpm: 150 });
  });

  it('lit une trame « More Data » sans vitesse', () => {
    expect(decodeTreadmillData(u8(0x01, 0x01, 140))).toEqual({ heartRateBpm: 140 });
  });

  it('garde la vitesse d’une trame coupée avant ses champs facultatifs', () => {
    expect(decodeTreadmillData(u8(0x08, 0x01, 0xe8, 0x03))).toEqual({ speedKmh: 10 });
  });

  it('refuse une trame sans même sa vitesse', () => {
    expect(() => decodeTreadmillData(u8(0x00, 0x00, 0xe8))).toThrow(RangeError);
  });

  it('lit les capacités et la plage d’inclinaison', () => {
    expect(decodeTreadmillFeature(u8(0x08, 0, 0, 0, 0x02, 0, 0, 0))).toEqual({ incline: true, inclineControl: true });
    expect(decodeTreadmillFeature(u8(0, 0, 0, 0, 0x01, 0, 0, 0))).toEqual({ incline: false, inclineControl: false });
    expect(decodeInclinationRange(u8(0xe2, 0xff, 0x96, 0x00, 0x05, 0x00))).toEqual({ min: -3, max: 15, step: 0.5 });
  });

  it('encode la consigne d’inclinaison, bornée', () => {
    expect([...encodeTargetInclination(2.5)]).toEqual([0x03, 25, 0]);
    expect([...encodeTargetInclination(-20)]).toEqual([0x03, 0x9c, 0xff]);
    expect([...encodeTargetInclination(99)]).toEqual([0x03, 0x90, 0x01]);
  });
});

describe('RSC Measurement (capteur de foulée)', () => {
  it('décode vitesse, cadence, foulée, distance et course', () => {
    const f = decodeRsc(u8(0x07, 0x00, 0x03, 172, 0x69, 0x00, 0x39, 0x30, 0x00, 0x00));
    expect(f).toEqual({ speedMs: 3, cadence: 172, strideLengthM: 1.05, totalDistanceM: 1234.5, running: true });
  });

  it('ne dit ni course ni marche quand le capteur ne le sait pas', () => {
    expect(decodeRsc(u8(0x00, 0x80, 0x01, 120), false)).toEqual({ speedMs: 1.5, cadence: 120 });
    expect(rscStatusSupported(u8(0x04, 0x00))).toBe(true);
    expect(rscStatusSupported(u8(0x03, 0x00))).toBe(false);
  });

  it('garde la mesure d’une trame qui annonce une foulée sans l’envoyer', () => {
    expect(decodeRsc(u8(0x01, 0x00, 0x03, 170), false)).toEqual({ speedMs: 3, cadence: 170 });
  });

  it('ramène les foulées par minute à des pas', () => {
    expect(stepCadence({ cadence: 86, speedMs: 3 })).toBe(172);
    expect(stepCadence({ cadence: 172, speedMs: 3 })).toBe(172);
    expect(stepCadence({ cadence: 58, speedMs: 1.3 })).toBe(116);
    expect(stepCadence({ cadence: 112, speedMs: 1.3 })).toBe(112);
    expect(stepCadence({ cadence: 60, speedMs: 3, running: false })).toBe(120);
    expect(stepCadence({ cadence: 0, speedMs: 3 })).toBeUndefined();
  });
});

describe('WalkingPad', () => {
  const status = (belt: number, speed: number) =>
    u8(0xf8, 0xa2, belt, speed, 0x01, 0x00, 0x01, 0x2c, 0x00, 0x00, 0x64, 0x00, 0x05, 0xdc, 0, 0, 0, 0, 0xfd);

  it('lit vitesse, durée, distance et pas', () => {
    expect(decodeWalkingPadStatus(status(1, 50))).toEqual({ beltState: 1, speedKmh: 5, durationS: 300, distanceM: 1000, steps: 1500 });
  });

  it('bande arrêtée : vitesse nulle, même si la consigne reste', () => {
    expect(decodeWalkingPadStatus(status(5, 50))!.speedKmh).toBe(0);
  });

  it('ignore les autres messages', () => {
    expect(decodeWalkingPadStatus(u8(0xf8, 0xa7, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12))).toBeUndefined();
    expect(decodeWalkingPadStatus(u8(0xf8, 0xa2, 1))).toBeUndefined();
  });

  it('demande l’état avec une somme de contrôle juste', () => {
    const a = WALKINGPAD_ASK_STATS;
    expect(a[a.length - 2]).toBe((a[1]! + a[2]! + a[3]!) & 0xff);
  });

  it('tire la cadence du compteur de pas', () => {
    const rate = new StepRate(6000);
    expect(rate.push(0, 100)).toBeUndefined();
    expect(rate.push(2000, 104)).toBeUndefined();
    expect(rate.push(4000, 108)).toBeCloseTo(120, 6);
    expect(rate.push(10000, 120)).toBeCloseTo(120, 6);
    // compteur remis à zéro : on repart d'une fenêtre vide
    expect(rate.push(11000, 2)).toBeUndefined();
  });
});
