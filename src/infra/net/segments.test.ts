import { describe, expect, it, vi } from 'vitest';
import { fetchBoards, sendEfforts } from './segments';

const reply = (status: number, body: unknown = {}) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe('les classements sur le réseau', () => {
  it('demande les segments voulus ; visiteur ou panne : rien', async () => {
    const f = reply(200, { me: 'u1', boards: [] });
    expect(await fetchBoards(['mur', 'col'], f)).toEqual({ me: 'u1', boards: [] });
    expect(f).toHaveBeenCalledWith('/api/segments?ids=mur,col', { credentials: 'same-origin' });
    expect(await fetchBoards(undefined, reply(401))).toBeUndefined();
    expect(await fetchBoards(undefined, vi.fn(async () => { throw new TypeError('réseau'); }))).toBeUndefined();
  });

  it('envoie avec l’en-tête anti-CSRF ; un refus définitif jette, une panne garde', async () => {
    const efforts = [{ id: 'a' }] as never[];
    const f = reply(200, { accepted: [], rejected: [] });
    expect(await sendEfforts(efforts, f)).toEqual({ accepted: [], rejected: [] });
    expect(f).toHaveBeenCalledWith('/api/segments/efforts', expect.objectContaining({ method: 'POST', body: JSON.stringify({ efforts }) }));
    expect(await sendEfforts(efforts, reply(400))).toEqual({ accepted: [], rejected: ['a'] });
    expect(await sendEfforts(efforts, reply(500))).toBeUndefined();
    expect(await sendEfforts(efforts, reply(401))).toBeUndefined();
  });
});
