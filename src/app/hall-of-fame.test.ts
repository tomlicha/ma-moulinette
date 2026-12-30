import { describe, expect, it } from 'vitest';
import type { SegmentsResponse } from '../infra/net/segments';
import { HallOfFame, type HallState } from './hall-of-fame';

const response: SegmentsResponse = { me: 'moi', boards: [] };
const settle = () => new Promise((r) => setTimeout(r, 0));

function setup(user: string | undefined = 'moi') {
  const shown: HallState[] = [];
  const pending: ((r: SegmentsResponse | undefined) => void)[] = [];
  const hall = new HallOfFame({ userId: () => user, fetch: () => new Promise((r) => pending.push(r)), show: (s) => shown.push(s) });
  return { hall, shown, pending };
}

describe('HallOfFame', () => {
  it('à l’ouverture, charge les classements puis les montre', async () => {
    const { hall, shown, pending } = setup();
    hall.open();
    expect(shown).toEqual([{ status: 'loading' }]);
    pending[0]!(response);
    await settle();
    expect(shown[1]).toEqual({ status: 'ready', response, selectedId: undefined });
  });

  it('un visiteur n’interroge pas le serveur', () => {
    const { hall, shown, pending } = setup('');
    hall.open();
    expect(shown).toEqual([{ status: 'visitor' }]);
    expect(pending).toHaveLength(0);
  });

  it('sans réponse, le dire ; « Réessayer » recharge', async () => {
    const { hall, shown, pending } = setup();
    hall.open();
    pending[0]!(undefined);
    await settle();
    expect(shown.at(-1)).toEqual({ status: 'error' });
    hall.retry();
    pending[1]!(response);
    await settle();
    expect(shown.at(-1)).toMatchObject({ status: 'ready' });
  });

  it('choisir un segment redessine sans recharger', async () => {
    const { hall, shown, pending } = setup();
    hall.open();
    hall.select('mur'); // trop tôt : ignoré
    pending[0]!(response);
    await settle();
    hall.select('mur');
    expect(shown.at(-1)).toEqual({ status: 'ready', response, selectedId: 'mur' });
    expect(pending).toHaveLength(1);
  });

  it('fermé avant la réponse : rien ne s’affiche ; rouvert : on relit', async () => {
    const { hall, shown, pending } = setup();
    hall.open();
    hall.close();
    pending[0]!(response);
    await settle();
    expect(shown).toEqual([{ status: 'loading' }]);
    hall.open();
    expect(pending).toHaveLength(2);
  });
});
