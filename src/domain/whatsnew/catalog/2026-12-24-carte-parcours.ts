import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  icon: 'map',
  title: 'La carte des parcours',
  text: 'Touche l’affiche du garage : tous les parcours sont posés sur une carte illustrée, tu en regardes un et tu le choisis.',
  target: { view: 'accueil', label: 'Voir la carte' },
} satisfies CatalogEntry;
