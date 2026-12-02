import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Séances de course en allure',
  text: 'En course à pied, l’écran Séances propose des séances en allure, comme 5 × 1 000 m ou un fractionné 6 × 3 min, au temps ou à la distance. Pendant la course, tu vois l’allure visée, la vitesse à régler sur ton tapis et les mètres qui restent, et l’application te prévient avant chaque changement.',
  icon: 'run',
  target: { view: 'seances', label: 'Voir les séances' },
} satisfies CatalogEntry;
