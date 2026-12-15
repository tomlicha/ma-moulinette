import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  icon: 'home',
  title: 'La vitrine de tes défis',
  text: 'Au-dessus du tableau, une vitrine garde une place à chacun des 22 défis : les réussis y brillent en coupe ou en médaille, les autres restent des énigmes. Touche-la pour lire chaque défi.',
  art: 'home',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
