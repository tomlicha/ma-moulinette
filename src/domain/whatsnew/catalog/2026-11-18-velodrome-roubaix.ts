import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Vélodrome de Roubaix',
  text: "Une piste à l'est du Moulin : le parcours « Vélodrome » est dans le menu, son icône sur la carte du monde.",
  icon: 'track',
  art: 'velodrome',
  target: { view: 'accueil', label: 'Choisir la piste' },
} satisfies CatalogEntry;
