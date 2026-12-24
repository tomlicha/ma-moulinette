import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Une piste d’athlétisme',
  text: 'Au cœur du vélodrome, cours tes tours de 400 m : mets le garage en course à pied et choisis « Stade ».',
  icon: 'track',
  target: { view: 'accueil', label: 'Choisir le stade' },
} satisfies CatalogEntry;
