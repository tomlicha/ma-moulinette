import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'L’Alpe au bout de la route',
  text: 'Pars du Village vers l’ouest et monte à l’Alpe d’Huez sans repasser par l’accueil : au sommet, un téléphérique te ramène en 90 s, ou tu redescends à vélo.',
  icon: 'route',
  target: { view: 'accueil', label: 'Aller rouler' },
} satisfies CatalogEntry;
