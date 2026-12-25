import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Le garage prend vie',
  text: 'La porte grince, tes pas résonnent, le vélo se décroche, et les bruits du parcours choisi entrent quand la porte se lève. Un haut-parleur en haut de l’écran coupe le son d’un geste.',
  icon: 'home',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
