import { describe, expect, it } from 'vitest';
import { localisedPage } from './vite.ts';

const built = `<!doctype html><html lang="fr-CA"><head>
<link rel="canonical" href="https://mamoulinette.com/" />
<meta property="og:url" content="https://mamoulinette.com/" />
<script>var reprise = 1;</script>
<link rel="manifest" href="/manifest.webmanifest" />
<meta name="description" content="Une appli gratuite" />
<meta property="og:locale" content="fr_CA" />
<script type="application/ld+json">
{ "@context": "https://schema.org", "@type": "SoftwareApplication", "name": "Ma Moulinette", "url": "https://mamoulinette.com/", "description": "Une appli", "inLanguage": "fr-CA", "featureList": ["Export"], "offers": { "@type": "Offer", "price": "0" } }
</script>
<script type="application/ld+json">
{ "@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [{ "@type": "Question", "name": "Gratuite ?", "acceptedAnswer": { "@type": "Answer", "text": "Oui." } }] }
</script>
<script type="module" crossorigin src="/assets/index-abc.js"></script>
</head><body><button>Brancher</button>
<a href="/home-trainers-compatibles">Compatibles</a>
<details><summary>Est-elle gratuite ?</summary><p>Oui, <b>toujours</b>.</p></details></body></html>`;

const dict = { Brancher: 'Connect', '{n} km': '{n} km', 'Une appli gratuite': 'A free app', 'Est-elle gratuite ?': 'Is it free?', 'Oui, <b>toujours</b>.': 'Yes, <b>always</b>.' };
const manifest = '{"name":"Ma Moulinette","lang":"fr-CA","start_url":"/","scope":"/","description":"Vélo","icons":[]}';

describe('localisedPage', () => {
  const { page, script, webmanifest } = localisedPage(built, 'en', dict, manifest);
  const data = [...page.source.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]!));

  it('écrit la page à /en/, traduite, à son adresse de référence', () => {
    expect(page.fileName).toBe('en/index.html');
    expect(page.source).toContain('<html lang="en">');
    expect(page.source).toContain('<button>Connect</button>');
    expect(page.source).toContain('<link rel="canonical" href="https://mamoulinette.com/en/" />');
    expect(page.source).toContain('<meta property="og:url" content="https://mamoulinette.com/en/" />');
  });

  it('pose le dictionnaire avant l’application, par un script classique', () => {
    expect(script.fileName).toMatch(/^assets\/i18n-en-[0-9a-f]{8}\.js$/);
    expect(script.source).toBe(`window.__mmLang=${JSON.stringify({ lang: 'en', dict })};`);
    expect(page.source).toContain(`<script src="/${script.fileName}"></script>\n<script type="module"`);
  });

  it('refuse une page sans application à précéder : le dictionnaire arriverait trop tard', () => {
    expect(() => localisedPage('<html lang="fr-CA"></html>', 'en', {}, manifest)).toThrow('script');
  });

  it('mène aux guides de la langue, et dit sa région aux aperçus de liens', () => {
    expect(page.source).toContain('<a href="/en/compatible-indoor-trainers">');
    expect(page.source).toContain('<meta property="og:locale" content="en_GB" />');
  });

  it('s’installe dans sa langue : un manifeste qui rouvre à son adresse', () => {
    expect(page.source).toContain('<link rel="manifest" href="/en/manifest.webmanifest" />');
    expect(webmanifest.fileName).toBe('en/manifest.webmanifest');
    expect(JSON.parse(webmanifest.source)).toMatchObject({ lang: 'en', start_url: '/en/', scope: '/', description: 'A free app', name: 'Ma Moulinette' });
  });

  it('ne laisse pas de français aux moteurs : les données structurées suivent la page', () => {
    expect(data[0]).toEqual({ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'Ma Moulinette', url: 'https://mamoulinette.com/en/', description: 'A free app', inLanguage: 'en', offers: { '@type': 'Offer', price: '0' } });
    expect(data[1].mainEntity).toEqual([{ '@type': 'Question', name: 'Is it free?', acceptedAnswer: { '@type': 'Answer', text: 'Yes, always.' } }]);
  });
});
