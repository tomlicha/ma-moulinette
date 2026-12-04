import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Points, niveaux et records',
  text: 'Chaque sortie à vélo te rapporte des points : tu montes de niveau, tu vois tes faits marquants à l’arrivée et tes records en touchant ton coureur sur l’accueil.',
  icon: 'layers',
  featured: true,
  target: { view: 'accueil', label: 'Voir mon niveau' },
} satisfies CatalogEntry;
