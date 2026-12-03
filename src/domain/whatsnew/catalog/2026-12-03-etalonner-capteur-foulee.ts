import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Étalonne ton capteur de foulée',
  text: 'Ton Stryd et ton tapis ne disent pas la même allure ? Recopie les deux sur l’affiche du capteur, dans Ton garage, et ta course suit la bonne.',
  icon: 'run',
  target: { view: 'appareils', label: 'Voir mon capteur' },
} satisfies CatalogEntry;
