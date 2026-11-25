import { describe, expect, it, vi } from 'vitest';
import { GARMIN_IMPORT_URL, GarminExport } from './garmin-export';

describe('GarminExport', () => {
  it('ouvre la page d’import de Garmin Connect puis télécharge le fichier FIT', async () => {
    const order: string[] = [];
    const log = vi.fn();
    const garmin = new GarminExport({ openPage: (url) => order.push(`page ${url}`), downloadFit: async () => { order.push('fit'); }, log });
    await garmin.run();
    expect(order).toEqual([`page ${GARMIN_IMPORT_URL}`, 'fit']);
    expect(GARMIN_IMPORT_URL).toBe('https://connect.garmin.com/modern/import-data');
    expect(log).toHaveBeenCalledOnce();
  });

  it('ouvre la page dans le geste de l’utilisateur, avant que le téléchargement ne réponde', () => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    const openPage = vi.fn();
    const done = new GarminExport({ openPage, downloadFit: () => pending, log: () => {} }).run();
    // Aucun `await` encore passé : si la page s'ouvrait après, le navigateur la bloquerait.
    expect(openPage).toHaveBeenCalledWith(GARMIN_IMPORT_URL);
    release();
    return done;
  });

  it('laisse remonter un échec du téléchargement', async () => {
    const garmin = new GarminExport({ openPage: () => {}, downloadFit: async () => { throw new Error('encodage'); }, log: () => {} });
    await expect(garmin.run()).rejects.toThrow('encodage');
  });
});
