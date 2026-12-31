/** Les pages de contenu (référencement), statiques dans public/ : servies à leur adresse sans « .html », reliées entre elles. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const SITE = 'https://mamoulinette.com';
const PAGES = ['application-home-trainer-gratuite', 'home-trainer-ipad-iphone', 'home-trainers-compatibles', 'seances-zwo-erg-mrc'];

const url = (p: string) => new URL(`../../${p}`, import.meta.url);
const read = (p: string) => readFileSync(url(p), 'utf8');
const all = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => m[1]!);
const hrefs = (html: string) => all(html, /<a\s[^>]*href="([^"]+)"/g);

/** Une adresse du site mène-t-elle à un fichier ? (sinon le serveur répondrait l'application, sans erreur) */
const served = (path: string) => path === '/' || existsSync(url(`public${path}`)) || existsSync(url(`public${path}.html`));

describe.each(PAGES)('page de contenu %s', (slug) => {
  const html = () => read(`public/${slug}.html`);

  it('se présente aux moteurs : langue, un seul titre principal, description, adresse de référence', () => {
    expect(html()).toContain('<html lang="fr-CA">');
    expect(all(html(), /<h1[^>]*>([\s\S]*?)<\/h1>/g)).toHaveLength(1);
    expect(all(html(), /<title>([^<]*)<\/title>/g)[0]!.length).toBeLessThanOrEqual(65);
    const description = all(html(), /<meta name="description" content="([^"]*)">/g)[0]!;
    expect(description.length).toBeGreaterThanOrEqual(70);
    expect(description.length).toBeLessThanOrEqual(160);
    expect(all(html(), /<link rel="canonical" href="([^"]*)">/g)).toEqual([`${SITE}/${slug}`]);
  });

  it('mène à l’application et aux trois autres pages, sans lien qui tombe à côté', () => {
    const links = hrefs(html());
    expect(links).toContain('/');
    for (const other of PAGES.filter((p) => p !== slug)) expect(links).toContain(`/${other}`);
    for (const link of links.filter((l) => l.startsWith('/'))) expect([link, served(link)]).toEqual([link, true]);
  });

  it('est annoncée au sitemap, à llms.txt et depuis l’accueil', () => {
    expect(read('public/sitemap.xml')).toContain(`<loc>${SITE}/${slug}</loc>`);
    expect(read('public/llms.txt')).toContain(`${SITE}/${slug}`);
    expect(hrefs(read('index.html'))).toContain(`/${slug}`);
  });
});

describe('iPad et iPhone', () => {
  it('la FAQ de l’accueil nomme Bluefy, à l’écran comme dans ses données pour les moteurs', () => {
    const home = read('index.html');
    expect(all(home, /<summary>Quel navigateur faut-il utiliser \?<\/summary>\s*<p>([^<]*)<\/p>/g)[0]).toContain('Bluefy');
    expect(all(home, /"name":"Quel navigateur[^"]*","acceptedAnswer":\{"@type":"Answer","text":"([^"]*)"/g)[0]).toContain('Bluefy');
    expect(read('public/llms.txt')).toContain('Bluefy');
  });
});
