import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEPARTURE_WORKER } from '../tools/offline/departure.mjs';
import { frontDoor } from './front-door.ts';

const assets = { fetch: async (req: Request) => new Response(`fichier ${new URL(req.url).pathname}`, { headers: { 'Content-Type': 'text/javascript' } }) };
const open = (url: string, init?: RequestInit) => frontDoor(new Request(url, init), assets);

describe('frontDoor', () => {
  it('www renvoie vers le domaine nu, chemin et paramètres compris', async () => {
    const res = await open('https://www.mamoulinette.com/conditions?x=1');
    expect(res!.status).toBe(301);
    expect(res!.headers.get('location')).toBe('https://mamoulinette.com/conditions?x=1');
  });

  it('une page et un fichier du site viennent des ressources', async () => {
    expect(await (await open('https://mamoulinette.com/'))!.text()).toBe('fichier /');
    expect(await (await open('https://mamoulinette.com/assets/a.js'))!.text()).toBe('fichier /assets/a.js');
  });

  it('les nouveaux domaines en http passent en https : sans lui, ni Bluetooth ni hors-ligne sur un .com', async () => {
    for (const host of ['mamoulinette.com', 'www.mamoulinette.com']) {
      const res = (await open(`http://${host}/conditions?x=1`))!;
      expect(res.status).toBe(301);
      expect(res.headers.get('location')).toBe('https://mamoulinette.com/conditions?x=1');
    }
  });

  it('en local, http reste en http', async () => {
    expect((await open('http://localhost:8787/'))!.status).toBe(200);
  });

  it('/api/ continue vers l’application', () => {
    expect(open('https://mamoulinette.com/api/auth/me')).toBeUndefined();
  });
});

const OLD = 'https://ma-moulinette-ride.moulinette-ride.workers.dev';

describe('ancienne adresse', () => {
  it('toute page part vers le nouveau domaine, chemin et paramètres compris, sans #ancre ajoutée (le navigateur garde la sienne)', async () => {
    for (const path of ['/', '/conditions', '/?renderer=webgl2', '/favicon.svg']) {
      const res = (await open(OLD + path))!;
      expect(res.status).toBe(301);
      expect(res.headers.get('location')).toBe('https://mamoulinette.com' + path);
    }
  });

  it('API, webhooks, fichiers du build et liste des nouveautés restent sur place', async () => {
    expect(open(OLD + '/api/integrations/nolio/webhook', { method: 'POST' })).toBeUndefined();
    expect((await open(OLD + '/assets/a.js'))!.status).toBe(200);
    expect(await (await open(OLD + '/nouveautes.json?t=1'))!.text()).toBe('fichier /nouveautes.json');
  });

  it('le fichier de validation Google Search Console est servi sur place, en 200 à son adresse exacte', async () => {
    // Sans lui, pas de « Changement d'adresse » chez Google. Les fichiers .html du site partent en 307 vers l'adresse sans
    // extension : celui-ci est rendu par le Worker, sans redirection.
    for (const method of ['GET', 'HEAD']) {
      const res = (await open(OLD + '/google8446eaf7b91802e9.html', { method }))!;
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/html');
      if (method === 'GET') expect(await res.text()).toBe('google-site-verification: google8446eaf7b91802e9.html');
    }
  });

  it('/sw.js rend le script de départ, sans cache', async () => {
    const res = (await open(OLD + '/sw.js'))!;
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/javascript');
    expect(res.headers.get('cache-control')).toBe('no-cache');
    expect(await res.text()).toBe(DEPARTURE_WORKER);
  });

  it('nouveau domaine, aperçus et localhost ne sont pas redirigés', async () => {
    for (const origin of ['https://mamoulinette.com', 'https://x-ma-moulinette-ride.moulinette-ride.workers.dev', 'http://localhost:8787']) {
      expect(await (await open(origin + '/sw.js'))!.text()).toBe('fichier /sw.js');
      expect((await open(origin + '/conditions'))!.status).toBe(200);
    }
  });
});

describe('ancienne adresse, cycliste connecté', () => {
  const handed = new Response(null, { status: 302, headers: { location: 'https://mamoulinette.com/api/auth/move?ticket=t' } });
  const navigation = { headers: { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' } };
  const visit = (url: string, init: RequestInit, carry: () => Promise<Response | undefined>) => frontDoor(new Request(url, init), assets, carry);

  it('une page ouverte passe par le transfert de session, avec ou sans en-têtes Sec-Fetch', async () => {
    expect(await visit(`${OLD}/conditions`, navigation, async () => handed)).toBe(handed);
    expect(await visit(`${OLD}/`, { headers: { accept: 'text/html,application/xhtml+xml' } }, async () => handed)).toBe(handed);
  });

  it('un fichier, un cadre ou un envoi ne créent pas de ticket', async () => {
    let asked = 0;
    const carry = async () => ((asked += 1), handed);
    const notPages: RequestInit[] = [{ headers: { 'sec-fetch-mode': 'no-cors', 'sec-fetch-dest': 'image' } }, { headers: { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'iframe' } }, { headers: { accept: '*/*' } }, { method: 'HEAD', headers: { accept: 'text/html' } }];
    for (const init of notPages) {
      expect((await visit(`${OLD}/favicon.svg`, init, carry))!.headers.get('location')).toBe('https://mamoulinette.com/favicon.svg');
    }
    expect((await visit(`${OLD}/sw.js`, navigation, carry))!.status).toBe(200);
    expect(asked).toBe(0);
  });

  it('un préchargement du navigateur est refusé : le vrai lancement redemande, avec son transfert', async () => {
    const res = (await visit(`${OLD}/`, { headers: { 'sec-fetch-dest': 'document', 'sec-purpose': 'prefetch;prerender' } }, async () => handed))!;
    expect(res.status).toBe(503);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('sans session, la redirection permanente ; si la base ne répond pas, une temporaire', async () => {
    for (const [status, carry] of [[301, async () => undefined], [302, async () => Promise.reject(new Error('D1'))]] as const) {
      const res = (await visit(`${OLD}/?x=1`, navigation, carry))!;
      expect(res.status).toBe(status);
      expect(res.headers.get('location')).toBe('https://mamoulinette.com/?x=1');
    }
  });

  it('une panne ne laisse pas de redirection gardée : le passage suivant redemande le transfert', async () => {
    const res = (await visit(`${OLD}/`, navigation, async () => Promise.reject(new Error('D1'))))!;
    expect(res.status).toBe(302);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('le nouveau domaine et les aperçus n’appellent jamais le transfert', async () => {
    for (const origin of ['https://mamoulinette.com', 'https://x-ma-moulinette-ride.moulinette-ride.workers.dev']) {
      expect((await visit(origin + '/', navigation, async () => handed))!.status).toBe(200);
    }
  });
});

describe('wrangler.app.toml', () => {
  const config = readFileSync(new URL('../wrangler.app.toml', import.meta.url), 'utf8');

  it('toute requête passe par le Worker : sinon les pages échappent à la porte d’entrée', () => {
    expect(config).toMatch(/^run_worker_first = true$/m);
  });

  it('les deux domaines sont déclarés au niveau racine, avant toute table', () => {
    const root = config.slice(0, config.search(/^\[/m));
    expect(root).toContain('{ pattern = "mamoulinette.com", custom_domain = true }');
    expect(root).toContain('{ pattern = "www.mamoulinette.com", custom_domain = true }');
  });

  it('en local, `npm run dev:api` garde l’origine localhost : sans cela wrangler donne au Worker celle du premier domaine', () => {
    const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };
    expect(scripts['dev:api']).toContain('--port 8787 --local-upstream localhost:8787');
  });
});
