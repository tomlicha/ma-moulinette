import { describe, expect, it } from 'vitest';
import { GarageLoading } from './garage-loading';

function setup() {
  const shown: [number, string][] = [];
  const loading = new GarageLoading({ show: (done, step) => shown.push([done, step]), hide: () => shown.push([-1, 'caché']) });
  return { loading, shown };
}

describe('GarageLoading', () => {
  it('avance d’étape en étape, chacune avec son geste d’atelier', () => {
    const { loading, shown } = setup();
    loading.start();
    for (const stage of ['kit', 'models', 'room', 'paint', 'image', 'wardrobe'] as const) loading.reach(stage);
    expect(shown.map(([, step]) => step)).toEqual(['On ouvre le garage', 'Changement de pneu', 'Graissage de la chaîne', 'Réglage du dérailleur', 'Serrage des freins', 'On gonfle les pneus', 'On range la penderie']);
    const done = shown.map(([d]) => d);
    expect(done).toEqual([...done].sort((a, b) => a - b));
    expect(done.at(-1)).toBeLessThan(1);
  });

  it('suit la préparation des matières entre son étape et la suivante, sans jamais reculer', () => {
    const { loading, shown } = setup();
    loading.start();
    loading.reach('paint');
    const from = shown.at(-1)![0];
    loading.within(0.5);
    const half = shown.at(-1)![0];
    expect(half).toBeGreaterThan(from);
    loading.within(0.2);
    loading.reach('models');
    expect(shown.at(-1)![0]).toBe(half);
    loading.within(1);
    const full = shown.at(-1)![0];
    loading.reach('image');
    expect(shown.at(-1)![0]).toBeGreaterThanOrEqual(full);
  });

  it('fini, elle se cache ; au retour de la sortie, elle repart de zéro', () => {
    const { loading, shown } = setup();
    loading.start();
    loading.reach('image');
    loading.finish();
    expect(shown.at(-1)).toEqual([-1, 'caché']);
    loading.start();
    expect(shown.at(-1)![0]).toBeLessThan(0.1);
  });
});
