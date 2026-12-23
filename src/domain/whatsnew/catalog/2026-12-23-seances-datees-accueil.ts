import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  icon: 'home',
  title: 'La date de tes séances d’un coup d’œil',
  text: 'Sur l’accueil, chaque séance prévue porte son carré avec le jour, comme sur l’écran Séances : orange pour celle du jour, rose pour celle en retard.',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
