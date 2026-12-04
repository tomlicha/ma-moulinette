import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Règle tes zones de course',
  text: 'Depuis ta fiche, sur l’accueil, « Zones de course » : saisis ton allure au seuil et tes zones cardiaques, et tes courses comme tes séances se calent sur toi.',
  icon: 'run',
  target: { view: 'accueil', label: 'Ouvrir ma fiche' },
} satisfies CatalogEntry;
