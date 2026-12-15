import { beforeEach, describe, expect, it, vi } from 'vitest';

const studio = vi.hoisted(() => ({ created: 0, shots: [] as ((b: Blob) => void)[] }));
vi.mock('./piece-studio', () => ({
  PieceStudio: {
    create: async () => {
      studio.created++;
      return { shoot: () => new Promise<Blob>((ok) => studio.shots.push(ok)), dispose: () => {} };
    },
  },
}));

const { pieceShot, releaseShots } = await import('./piece-shots');
const settle = () => new Promise((ok) => setTimeout(ok, 0));

describe('pieceShot : les photos des cases et la fermeture du vestiaire', () => {
  beforeEach(() => {
    releaseShots();
    studio.created = 0;
    studio.shots.length = 0;
  });

  it('une photo en cours quand le vestiaire se ferme : rejetée (jamais gardée), refaite à la réouverture', async () => {
    const first = pieceShot('helmet', { helmet: { color: 1 } }, 'bike', 'm') as Promise<string>;
    await settle();
    expect(studio.shots).toHaveLength(1);
    releaseShots();
    studio.shots[0]!(new Blob(['x']));
    await expect(first).rejects.toThrow();
    const again = pieceShot('helmet', { helmet: { color: 1 } }, 'bike', 'm') as Promise<string>;
    await settle();
    studio.shots[1]!(new Blob(['y']));
    expect(typeof (await again)).toBe('string');
  });

  it('fermé avant que le studio existe : aucun studio n’est créé', async () => {
    const shot = pieceShot('saddle', { saddle: { color: 2 } }, 'bike', 'f') as Promise<string>;
    releaseShots();
    await expect(shot).rejects.toThrow();
    expect(studio.created).toBe(0);
  });
});
