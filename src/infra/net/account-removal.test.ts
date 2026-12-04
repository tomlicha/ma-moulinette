import { describe, expect, it } from 'vitest';
import { CSRF_HEADER } from '../../shared/protocol/csrf';
import { deleteAccount } from './account-removal';

describe('demande de suppression du compte', () => {
  it('poste avec l’en-tête anti-CSRF et rend les services non prévenus', async () => {
    let seen: { url: string; method?: string; csrf: string | null } | undefined;
    const out = await deleteAccount(async (input, init) => {
      seen = { url: String(input), method: init?.method, csrf: new Headers(init?.headers).get(CSRF_HEADER) };
      return Response.json({ deleted: true, notNotified: ['garmin'] });
    });
    expect(seen).toEqual({ url: '/api/account/delete', method: 'POST', csrf: '1' });
    expect(out).toEqual({ notNotified: ['garmin'] });
  });

  it('ne tient pas pour effacé ce que le serveur ne confirme pas', async () => {
    await expect(deleteAccount(async () => Response.json({ error: 'not_signed_in' }, { status: 401 }))).rejects.toThrow('not_signed_in');
    await expect(deleteAccount(async () => new Response('<!doctype html>', { status: 200 }))).rejects.toThrow('HTTP 200');
  });
});
