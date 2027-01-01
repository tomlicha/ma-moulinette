import { describe, expect, it } from 'vitest';
import { translateHtml } from './html.ts';

const dict = {
  'Brancher': 'Connect',
  'Mets ton appareil <b>à plat</b>.': 'Lay your device <b>flat</b>.',
  'Guides': 'Guides',
  'Fermer': 'Close',
  'Une appli gratuite': 'A free app',
  'Lire la suite': 'Read more',
};
const run = (html: string) => translateHtml(html, dict, 'en');

describe('translateHtml', () => {
  it('traduit les textes en gardant les espaces autour, et dit la langue de la page', () => {
    expect(run('<html lang="fr-CA"><button>\n  Brancher\n</button></html>').html).toBe('<html lang="en"><button>\n  Connect\n</button></html>');
  });

  it('une phrase coupée par des balises de texte reste une seule phrase', () => {
    expect(run('<p>Mets ton appareil\n <b>à plat</b>.</p>').html).toBe('<p>Lay your device <b>flat</b>.</p>');
  });

  it('un lien seul se traduit sans sa balise', () => {
    expect(run('<li><a href="/x">Lire la suite</a></li>').html).toBe('<li><a href="/x">Read more</a></li>');
  });

  it('des liens côte à côte sont autant de phrases ; une icône vide n’entre pas dans la phrase', () => {
    expect(run('<nav>\n  <a href="/a">Lire la suite</a>\n  <a href="/b">Fermer</a>\n</nav>').html).toBe('<nav>\n  <a href="/a">Read more</a>\n  <a href="/b">Close</a>\n</nav>');
    expect(run('<li><i></i>Brancher <br></li>').html).toBe('<li><i></i>Connect <br></li>');
  });

  it('traduit les attributs lus par le cycliste et les moteurs', () => {
    const got = run('<button aria-label="Fermer" data-row="Fermer"></button><meta name="description" content="Une appli gratuite"><meta name="author" content="Ma Moulinette">');
    expect(got.html).toBe('<button aria-label="Close" data-row="Fermer"></button><meta name="description" content="A free app"><meta name="author" content="Ma Moulinette">');
  });

  it('une traduction avec des guillemets droits ne coupe pas l’attribut', () => {
    expect(translateHtml('<button aria-label="Fermer"></button>', { Fermer: 'Close "Guides"' }, 'en').html).toBe('<button aria-label="Close &quot;Guides&quot;"></button>');
  });

  it('ne touche ni aux scripts, ni aux styles, ni aux commentaires, ni au texte sans lettres', () => {
    const html = '<!-- Brancher --><script>const a = "Brancher";</script><style>.a::after{content:"Brancher"}</style><b>42 · </b>&nbsp;';
    expect(run(html)).toEqual({ html, keys: [], missing: [] });
  });

  it('liste les textes sans traduction, laissés en français', () => {
    const got = run('<p>Rouler</p><input placeholder="Ton nom">');
    expect(got.missing).toEqual(['Rouler', 'Ton nom']);
    expect(got.html).toContain('<p>Rouler</p>');
  });
});
