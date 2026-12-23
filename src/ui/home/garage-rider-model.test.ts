import { describe, expect, it } from 'vitest';
import type { RiderSheetState } from '../../app/garage-rider-sheet';
import { riderPanel } from './garage-rider-model';

const state = (over: Partial<RiderSheetState> = {}): RiderSheetState => ({
  sport: 'bike', ftpW: 200, massKg: 80, massLocked: false, paceSPerKm: 300, heart: ['130', '145', '160', '175'], heartInvalid: false, ...over,
});

describe('le modèle du panneau du coureur', () => {
  it('à vélo : W/kg et six zones à la mesure de leurs watts', () => {
    const p = riderPanel(state());
    expect(p.kicker).toBe('Cycliste');
    expect(p.wkg).toBe('2,50');
    expect(p.power).toHaveLength(6);
    expect(p.power[0]).toMatchObject({ id: 'z1', label: 'Z1 · Récupération', range: '≤ 111 W' });
    expect(p.power[0]!.share).toBeCloseTo(111 / 290, 3);
    expect(p.power[5]!.share).toBe(1);
  });

  it('en course : l’allure au seuil et ses zones', () => {
    const p = riderPanel(state({ sport: 'run' }));
    expect(p.kicker).toBe('Coureur');
    expect(p.pace.text).toBe('5:00');
    expect(p.pace.zones[0]).toEqual({ id: 'z1', label: 'Z1 Récupération', range: 'plus lent que 6:24' });
  });

  it('cardio : une zone de plus que de plafonds, chacune partant du battement suivant', () => {
    const p = riderPanel(state());
    expect(p.heart).toHaveLength(5);
    expect(p.heart[0]).toEqual({ n: 1, from: '', value: '130' });
    expect(p.heart[1]).toEqual({ n: 2, from: '131', value: '145' });
    expect(p.heart[4]).toEqual({ n: 5, from: '176', value: undefined });
    expect(p.heartError).toBe('');
  });

  it('cardio vide ou refusé', () => {
    expect(riderPanel(state({ heart: ['', '', '', ''] })).heart[4]!.from).toBe('…');
    expect(riderPanel(state({ heartInvalid: true })).heartError).toBe('Zones cardiaques : remplis chaque plafond, de plus en plus haut (30 à 250 bpm).');
  });
});
