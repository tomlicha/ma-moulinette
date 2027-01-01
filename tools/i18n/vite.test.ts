import { describe, expect, it } from 'vitest';
import { localisedPage } from './vite.ts';

const built = `<!doctype html><html lang="fr-CA"><head>
<link rel="canonical" href="https://mamoulinette.com/" />
<meta property="og:url" content="https://mamoulinette.com/" />
<script>var reprise = 1;</script>
<script type="module" crossorigin src="/assets/index-abc.js"></script>
</head><body><button>Brancher</button></body></html>`;

describe('localisedPage', () => {
  const { page, script } = localisedPage(built, 'en', { Brancher: 'Connect', '{n} km': '{n} km' });

  it('écrit la page à /en/, traduite, à son adresse de référence', () => {
    expect(page.fileName).toBe('en/index.html');
    expect(page.source).toContain('<html lang="en">');
    expect(page.source).toContain('<button>Connect</button>');
    expect(page.source).toContain('<link rel="canonical" href="https://mamoulinette.com/en/" />');
    expect(page.source).toContain('<meta property="og:url" content="https://mamoulinette.com/en/" />');
  });

  it('pose le dictionnaire avant l’application, par un script classique', () => {
    expect(script.fileName).toMatch(/^assets\/i18n-en-[0-9a-f]{8}\.js$/);
    expect(script.source).toBe('window.__mmLang={"lang":"en","dict":{"Brancher":"Connect","{n} km":"{n} km"}};');
    expect(page.source).toContain(`<script src="/${script.fileName}"></script>\n<script type="module"`);
  });

  it('refuse une page sans application à précéder : le dictionnaire arriverait trop tard', () => {
    expect(() => localisedPage('<html lang="fr-CA"></html>', 'en', {})).toThrow('script');
  });
});
