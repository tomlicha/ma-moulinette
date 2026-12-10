import { describe, expect, it } from 'vitest';
import { nolioHandler } from './testing/nolio-fakes.ts';

/**
 * La page de retour de l'autorisation, jouée avec une fausse fenêtre. Nolio envoie `Cross-Origin-Opener-Policy: same-origin` :
 * au retour, `window.opener` est vide, la page ne peut parler à l'application que par un canal entre fenêtres du même site.
 */
async function callbackScript(query = 'code=good-code'): Promise<string> {
  const app = nolioHandler();
  const get = (path: string, cookie?: string) => new Request(`https://moulinette.test/api/integrations/nolio/${path}`, cookie ? { headers: { cookie } } : undefined);
  const login = (await app.handler(get('login')))!;
  const state = new URL(login.headers.get('location')!).searchParams.get('state')!;
  const page = await (await app.handler(get(`callback?${query}&state=${state}`, login.headers.get('set-cookie')!.split(';')[0])))!.text();
  return /<script>([\s\S]*)<\/script>/.exec(page)![1]!;
}

function run(script: string, { opener, appListens }: { opener: boolean; appListens: boolean }) {
  const seen = { toOpener: [] as string[], broadcast: [] as string[], closed: 0, replaced: [] as string[], text: '' };
  const timers: { at: number; run: () => void }[] = [];
  class Channel {
    onmessage: ((event: { data: string }) => void) | null = null;
    postMessage(data: string) {
      seen.broadcast.push(data);
      if (appListens) timers.push({ at: 1, run: () => this.onmessage?.({ data: `${data}:ack` }) });
    }
  }
  const window = {
    opener: opener ? { postMessage: (data: string) => seen.toOpener.push(data) } : null,
    close: () => { seen.closed++; },
  };
  const location = { origin: 'https://moulinette.test', replace: (to: string) => seen.replaced.push(to) };
  const paragraph = { set textContent(value: string) { seen.text = value; } };
  const setTimeout = (fn: () => void, ms = 0) => timers.push({ at: ms, run: fn });
  new Function('window', 'location', 'document', 'BroadcastChannel', 'setTimeout', script)(window, location, { querySelector: () => paragraph }, Channel, setTimeout);
  // Chaque minuterie sort de la file avant de jouer : celle qu'elle pose, même plus courte, ne la rejoue pas.
  while (timers.length) {
    timers.sort((a, b) => a.at - b.at);
    timers.shift()!.run();
  }
  return seen;
}

describe('page de retour de Nolio', () => {
  it('lien avec la fenêtre d’origine intact : la prévient et se ferme', async () => {
    const seen = run(await callbackScript(), { opener: true, appListens: false });
    expect(seen).toMatchObject({ toOpener: ['nolio-connected'], closed: 1, replaced: [] });
  });

  it('lien coupé par Nolio : prévient l’application par le canal et se ferme, sans la recharger ici', async () => {
    const seen = run(await callbackScript(), { opener: false, appListens: true });
    expect(seen).toMatchObject({ broadcast: ['nolio-connected'], closed: 1, replaced: [] });
    // Si le navigateur refuse de fermer la fenêtre, elle le dit.
    expect(seen.text).toContain('Tu peux fermer cette fenêtre');
  });

  it('connexion faite dans la page de l’application, personne d’autre n’écoute : y revient', async () => {
    const seen = run(await callbackScript(), { opener: false, appListens: false });
    expect(seen).toMatchObject({ closed: 0, replaced: ['/'] });
  });

  it('échec avec le lien coupé : prévient l’application et laisse le message à lire', async () => {
    const seen = run(await callbackScript('error=access_denied'), { opener: false, appListens: true });
    expect(seen).toMatchObject({ broadcast: ['nolio-failed'], closed: 0, replaced: [] });
  });
});
