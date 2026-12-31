import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'La boutique du vestiaire',
  text: 'Chaque sortie te rapporte des gouttes : offre-toi un vélo acier à l’ancienne ou des roues carbone très hautes.',
  icon: 'layers',
  featured: true,
  target: { view: 'accueil', label: 'Ouvrir le garage' },
} satisfies CatalogEntry;
