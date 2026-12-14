import { describe, expect, it } from 'vitest';
import { checkItem } from './protocol';

const item = (id: string, body: unknown) => ({ kind: 'setting', id, body, updatedAt: 1000 });

describe('réglages textuels (repères des nouveautés)', () => {
  it('accepte l\'id d\'une entrée du catalogue', () => {
    expect(checkItem(item('whatsnew-announced', '2026-11-18-route-arc-en-ciel'))).toBeDefined();
    expect(checkItem(item('whatsnew-read', '2026-11-16'))).toBeDefined();
  });

  it('refuse un contenu qui n\'est pas un id', () => {
    expect(checkItem(item('whatsnew-read', 12))).toBeUndefined();
    expect(checkItem(item('whatsnew-read', 'a b'))).toBeUndefined();
    expect(checkItem(item('whatsnew-read', 'x'.repeat(65)))).toBeUndefined();
    expect(checkItem(item('whatsnew-read', ''))).toBeUndefined();
  });

  it('un réglage inconnu reste refusé, et la FTP reste un nombre borné', () => {
    expect(checkItem(item('whatsnew-autre', '2026-11-16'))).toBeUndefined();
    expect(checkItem(item('ftp', 'abc'))).toBeUndefined();
    expect(checkItem(item('ftp', 230))).toBeDefined();
  });

  it('une suppression reste permise', () => {
    expect(checkItem(item('whatsnew-read', null))).toBeDefined();
  });
});

describe('provenance des séances Final Surge', () => {
  const source = { provider: 'final-surge', externalId: 'workout-123', scheduledAt: '2026-11-20' };
  const workout = { name: 'Tempo', blocks: [{ type: 'steady', durationS: 300, power: 0.9 }], source };
  it('accepte et conserve la provenance Final Surge dans une séance synchronisée', () => {
    expect(checkItem({ kind: 'workout', id: 'workout_1', body: workout, updatedAt: 1000 })?.body).toMatchObject({ source });
  });
  it('accepte la provenance TrainingPeaks', () => {
    const tp = { provider: 'trainingpeaks', externalId: '987654321', scheduledAt: '2026-11-20' };
    expect(checkItem({ kind: 'workout', id: 'workout_1', body: { ...workout, source: tp }, updatedAt: 1000 })?.body).toMatchObject({ source: tp });
  });
  it('refuse une provenance externe invalide', () => {
    expect(checkItem({ kind: 'workout', id: 'workout_1', body: { ...workout, source: { provider: 'other', externalId: 'x' } }, updatedAt: 1000 })).toBeUndefined();
    expect(checkItem({ kind: 'workout', id: 'workout_1', body: { ...workout, source: { provider: 'final-surge', externalId: '' } }, updatedAt: 1000 })).toBeUndefined();
    expect(checkItem({ kind: 'workout', id: 'workout_1', body: { ...workout, source: { provider: 'final-surge', externalId: 'x', scheduledAt: 'yesterday' } }, updatedAt: 1000 })).toBeUndefined();
  });
});

describe('coefficient d’étalonnage de la course synchronisé', () => {
  it('accepte un coefficient plausible, refuse le reste', () => {
    const item = (body: unknown) => checkItem({ kind: 'setting', id: 'run-calibration', body, updatedAt: 1 });
    expect(item(0.962)).toBeDefined();
    expect(item(1.5)).toBeUndefined();
  });
});

describe('allure au seuil synchronisée', () => {
  it('accepte une allure plausible, refuse le reste', () => {
    const item = (body: unknown) => checkItem({ kind: 'setting', id: 'run-pace', body, updatedAt: 1 });
    expect(item(285)).toBeDefined();
    expect(item(30)).toBeUndefined();
  });
});
