import { describe, expect, it, vi } from 'vitest';
import type { PosterPlatform } from '../infra/share/poster-platform';
import { PosterShare } from './poster-share';

const data = { fileName: 'ma-moulinette-2027-01-02.png', title: 'Seuil' };

function share(over: Partial<PosterPlatform> = {}) {
  const platform = {
    canShare: vi.fn(() => true),
    share: vi.fn(async (_file: File) => 'shared' as 'shared' | 'cancelled' | 'refused' | 'busy'),
    save: vi.fn((_file: File) => true),
  };
  Object.assign(platform, over);
  const draw = vi.fn(async (_data: typeof data) => new Blob(['png'], { type: 'image/png' }));
  let time = 0;
  const wait = (ms = 2000) => void (time += ms);
  return { platform, draw, wait, poster: new PosterShare({ draw, platform, now: () => time }) };
}

const settled = () => new Promise((ok) => setTimeout(ok));

describe('PosterShare', () => {
  it('prépare l’image une fois pour les mêmes mots', () => {
    const { draw, poster } = share();
    poster.prepare(data);
    poster.prepare({ ...data });
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it('image prête : la feuille de partage s’ouvre dans le toucher, sans attendre', async () => {
    const { platform, poster } = share();
    poster.prepare(data);
    await settled();
    const sent = poster.send(data);
    expect(platform.share).toHaveBeenCalledTimes(1);
    expect(platform.share.mock.calls[0]![0]).toMatchObject({ name: data.fileName, type: 'image/png' });
    expect(await sent).toBe('shared');
    expect(platform.save).not.toHaveBeenCalled();
  });

  it('la sortie a changé : l’image est refaite', async () => {
    const { draw, poster } = share();
    poster.prepare(data);
    await poster.send({ ...data, title: 'Autre' });
    expect(draw).toHaveBeenCalledTimes(2);
    expect(draw.mock.calls[1]![0]).toMatchObject({ title: 'Autre' });
  });

  it('sans feuille de partage, le fichier est téléchargé', async () => {
    const { platform, poster } = share({ canShare: () => false });
    expect(await poster.send(data)).toBe('saved');
    expect(platform.share).not.toHaveBeenCalled();
    expect(platform.save).toHaveBeenCalledTimes(1);
  });

  it('feuille refermée : rien d’autre ; feuille refusée : le fichier est remis quand même', async () => {
    const closed = share({ share: vi.fn(async () => 'cancelled' as const) });
    expect(await closed.poster.send(data)).toBe('cancelled');
    expect(closed.platform.save).not.toHaveBeenCalled();
    const refused = share({ share: vi.fn(async () => 'refused' as const) });
    expect(await refused.poster.send(data)).toBe('saved');
  });

  it('rien ne permet de la remettre : on le sait', async () => {
    const { poster } = share({ canShare: () => false, save: () => false });
    expect(await poster.send(data)).toBe('failed');
  });

  it('toucher deux fois ne remet qu’une image', async () => {
    const { platform, poster, wait } = share();
    const first = poster.send(data);
    expect(await poster.send(data)).toBe('busy');
    expect(await first).toBe('shared');
    expect(platform.share).toHaveBeenCalledTimes(1);
    wait();
    expect(await poster.send(data)).toBe('shared');
  });

  it('double clic à la souris : un seul fichier, même téléchargé aussitôt', async () => {
    const { platform, poster, wait } = share({ canShare: () => false });
    poster.prepare(data);
    await settled();
    expect(await poster.send(data)).toBe('saved');
    wait(150);
    expect(await poster.send(data)).toBe('busy');
    expect(platform.save).toHaveBeenCalledTimes(1);
    wait();
    expect(await poster.send(data)).toBe('saved');
  });

  it('pendant que l’image se dessine encore, toucher de nouveau ne fait rien', async () => {
    const { platform, draw, poster, wait } = share();
    let ready = (_blob: Blob) => {};
    draw.mockImplementationOnce(() => new Promise<Blob>((ok) => (ready = ok)));
    const first = poster.send(data);
    wait(5000);
    expect(await poster.send(data)).toBe('busy');
    ready(new Blob(['png']));
    expect(await first).toBe('shared');
    expect(platform.share).toHaveBeenCalledTimes(1);
  });

  it('une feuille qui ne répond jamais ne bloque pas le bouton', async () => {
    const { platform, poster, wait } = share();
    platform.share.mockImplementationOnce(() => new Promise(() => {}));
    void poster.send(data);
    await settled();
    wait();
    expect(await poster.send(data)).toBe('shared');
  });

  it('une feuille déjà ouverte : rien d’autre, pas de fichier en plus', async () => {
    const { platform, poster } = share({ share: vi.fn(async () => 'busy' as const) });
    expect(await poster.send(data)).toBe('busy');
    expect(platform.save).not.toHaveBeenCalled();
  });

  it('dessin raté : on le dit, et le toucher suivant réessaie', async () => {
    const { draw, poster, wait } = share();
    draw.mockRejectedValueOnce(new Error('canevas'));
    poster.prepare(data);
    expect(await poster.send(data)).toBe('failed');
    wait();
    expect(await poster.send(data)).toBe('shared');
    expect(draw).toHaveBeenCalledTimes(2);
  });
});
