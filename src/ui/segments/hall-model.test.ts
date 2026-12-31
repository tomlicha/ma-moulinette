import { describe, expect, it } from 'vitest';
import type { SegmentRecord } from '../../domain/segments/boards';
import type { SegmentsResponse } from '../../infra/net/segments';
import { hallModel } from './hall-model';

const NOW = Date.parse('2026-12-30T12:00:00Z');
const rec = (userId: string, name: string, sec: number, day = '2026-12-29'): SegmentRecord => ({ userId, name, durationMs: sec * 1000, atMs: Date.parse(`${day}T10:00:00Z`) });

const response: SegmentsResponse = {
  me: 'moi',
  boards: [
    { segmentId: 'mur', day: [rec('a', 'Marie C', 210)], all: [rec('b', 'Paul D', 201.4, '2025-11-03'), rec('a', 'Marie C', 210), rec('moi', 'Tom L.', 240.2)] },
    { segmentId: 'col', day: [rec('moi', 'Tom L.', 912.3)], all: [rec('moi', 'Tom L.', 912.3)] },
    { segmentId: 'sprint-vallee', day: [rec('a', 'Marie C', 24.7)], all: [rec('a', 'Marie C', 24.7)] },
    { segmentId: 'camillien', day: [], all: [rec('b', 'Paul D', 287)] },
  ],
};
const find = (id: string, model = hallModel(response, undefined, NOW)) => model.areas.flatMap((a) => a.segments).find((s) => s.id === id)!;

describe('le hall of fame', () => {
  it('en tête, qui porte chaque maillot : « Toi » pour soi, et les deux records à la fois font le vert seul', () => {
    // Marie C tient le Mur (montée) et le sprint de la Vallée : elle porte le vert, comme au Tour.
    expect(hallModel(response, undefined, NOW).wearers).toEqual([
      { kind: 'polka', names: ['Toi'] },
      { kind: 'green', names: ['Marie C'] },
    ]);
  });

  it('les virages de l’Alpe ont leur groupe, après la montée', () => {
    const { areas } = hallModel(response, undefined, NOW);
    const bends = areas.find((a) => a.name === 'Virages de l’Alpe')!.segments;
    expect(bends).toHaveLength(21);
    expect(bends[0]).toMatchObject({ id: 'alpe-virage-21', kind: 'bend', name: 'Virage 21 → 20', summary: '683 m · 10,6 %' });
  });

  it('tous les segments, rangés par parcours', () => {
    const { areas } = hallModel(response, undefined, NOW);
    expect(areas.map((a) => a.name)).toEqual(['Les Érables', 'Montréal', 'Alpe d’Huez', 'Virages de l’Alpe', 'Mont-Tremblant', 'Arc-en-ciel']);
    expect(areas.flatMap((a) => a.segments)).toHaveLength(51);
    expect(areas.find((a) => a.name === 'Mont-Tremblant')!.segments.map((s) => s.name)).toEqual([
      'Tour de Mont-Tremblant', 'Montée Ryan vers la 117', 'Descente Ryan', '117 vers Labelle', 'Descente de la 117', 'Côte de la 117',
      '117 vers Tremblant', 'Sprint de Saint-Jovite', 'Côte Ryan', 'Montée Ryan vers le village', 'Chemin Duplessis',
      'Chemin Duplessis jusqu’au demi-tour',
      'Chemin Duplessis aller-retour',
      'Raidillon Duplessis', 'Descente Duplessis',
    ]);
  });

  it('le tour complet ouvre son parcours, avec sa longueur', () => {
    const { areas } = hallModel(response, undefined, NOW);
    const first = (name: string) => areas.find((a) => a.name === name)!.segments[0]!;
    expect(first('Montréal')).toMatchObject({ id: 'tour-gp-montreal', kind: 'lap' });
    expect(first('Mont-Tremblant')).toMatchObject({ id: 'tour-tremblant', kind: 'lap' });
    expect(first('Montréal').summary).toMatch(/^12,\d km$/);
  });

  it('un segment dit ses chiffres et le record du jour', () => {
    expect(find('mur')).toEqual({ id: 'mur', name: 'Le Mur', kind: 'climb', summary: '1,3 km · 7,3 %', dayRecord: 'Du jour : Marie C · 3:30,0' });
    expect(find('col').dayRecord).toBe('Du jour : Toi · 15:12,3');
    // Des temps, mais aucun depuis 24 h ; et un segment que personne n'a couru.
    expect(find('camillien')).toMatchObject({ dayRecord: 'Pas de temps depuis 24 h' });
    expect(find('pagnuelo').dayRecord).toBe('Premier temps à poser');
  });

  it('un segment ouvert : le top de tous les temps, sa ligne marquée, la date', () => {
    expect(hallModel(response, 'mur', NOW).detail).toEqual({
      id: 'mur',
      title: 'Le Mur',
      kind: 'climb',
      summary: '1,3 km · 7,3 %',
      rows: [
        { rank: 1, name: 'Paul D', time: '3:21,4', date: '3 nov. 2025', me: false },
        { rank: 2, name: 'Marie C', time: '3:30,0', date: '29 déc.', me: false },
        { rank: 3, name: 'Tom L.', time: '4:00,2', date: '29 déc.', me: true },
      ],
    });
  });

  it('pas plus de dix lignes', () => {
    const all = Array.from({ length: 14 }, (_, i) => rec(`u${i}`, `Coureur ${i}`, 200 + i));
    expect(hallModel({ me: 'moi', boards: [{ segmentId: 'mur', day: [], all }] }, 'mur', NOW).detail!.rows).toHaveLength(10);
  });

  it('sans choix, le premier segment couru de la liste ; un segment sans temps n’a pas de ligne', () => {
    expect(hallModel(response, undefined, NOW).detail!.id).toBe('col');
    expect(hallModel(response, 'pagnuelo', NOW).detail).toMatchObject({ title: 'Pagnuelo', rows: [] });
    expect(hallModel({ me: 'moi', boards: [] }, undefined, NOW).detail!.id).toBe('col');
  });
});
