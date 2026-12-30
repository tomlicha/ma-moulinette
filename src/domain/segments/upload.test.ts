import { describe, expect, it } from 'vitest';
import { segmentById, segmentLengthM } from './catalog';
import { splitCount } from './timer';
import { checkEffort, type EffortUpload } from './upload';

const SEGMENT = segmentById('sprint-canal')!; // 300 m
const splits = (durationMs: number) => {
  const n = splitCount(segmentLengthM(SEGMENT));
  return Array.from({ length: n }, (_, i) => Math.round(((i + 1) * durationMs) / n));
};
const effort = (over: Partial<EffortUpload> = {}): EffortUpload => {
  const durationMs = over.durationMs ?? 30_000;
  return { id: 'e1', segmentId: 'sprint-canal', durationMs, splitsMs: splits(durationMs), avgPowerW: 300, massKg: 70, ageMs: 0, ...over };
};

describe('vraisemblance d’un effort', () => {
  it('le tour de Tremblant se roule tranquillement : sept heures comptent', () => {
    const durationMs = 7 * 3_600_000;
    const lap = { ...effort({ segmentId: 'tour-tremblant', durationMs, avgPowerW: 120 }), splitsMs: Array.from({ length: 200 }, (_, i) => ((i + 1) * durationMs) / 200) };
    expect(checkEffort(lap)).toEqual(lap);
  });

  it('accepte un effort honnête, avec ou sans sortie, et ne garde que ses champs', () => {
    expect(checkEffort(effort())).toEqual(effort());
    expect(checkEffort({ ...effort({ rideId: 'r1' }), extra: 1 })).toEqual(effort({ rideId: 'r1' }));
  });

  it.each([
    ['pas un objet', null],
    ['identifiant vide', effort({ id: '' })],
    ['segment inconnu', effort({ segmentId: 'nulle-part' })],
    ['plus de 126 km/h', effort({ durationMs: 8000 })],
    ['plus de 12 h', effort({ durationMs: 12 * 3_600_000 + 1 })],
    ['passages en moins', { ...effort(), splitsMs: splits(30_000).slice(1) }],
    ['passages qui reculent', { ...effort(), splitsMs: splits(30_000).map((v, i) => (i === 3 ? 1 : v)) }],
    ['dernier passage différent du temps', { ...effort(), durationMs: 31_000 }],
    ['passage qui n’est pas un nombre', { ...effort(), splitsMs: splits(30_000).map((v, i) => (i === 0 ? '1' : v)) }],
    ['masse trop faible', effort({ massKg: 29 })],
    ['masse trop forte', effort({ massKg: 201 })],
    ['âge négatif', effort({ ageMs: -1 })],
    ['plus de 30 jours', effort({ ageMs: 30 * 86_400_000 + 1 })],
    ['puissance négative', effort({ avgPowerW: -1 })],
  ])('refuse : %s', (_name, raw) => {
    expect(checkEffort(raw)).toBeUndefined();
  });

  it.each([
    [30_000, 25],
    [240_000, 12],
    [1_100_000, 8],
    [1_500_000, 7],
  ])('refuse, sur %i ms, plus de %i W/kg', (durationMs, perKg) => {
    expect(checkEffort(effort({ durationMs, avgPowerW: perKg * 70 }))).toBeDefined();
    expect(checkEffort(effort({ durationMs, avgPowerW: perKg * 70 + 1 }))).toBeUndefined();
  });
});
