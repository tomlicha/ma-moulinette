import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Le vélodrome a son image',
  text: 'Sur l’accueil, le fond et la vignette du vélodrome montrent maintenant la piste, la tribune et l’arche d’arrivée.',
  icon: 'track',
  target: { view: 'accueil', label: 'Choisir la piste' },
} satisfies CatalogEntry;
