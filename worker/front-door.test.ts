import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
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
