import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Course à pied',
  text: 'Branche ton tapis de course ou ton capteur de foulée (Stryd, Polar, RunPod…) dans Ton garage, choisis « Course à pied », et cours dans le monde : ton allure, tes pas et ta zone s’affichent, et ta course part sur Strava en fin de séance.',
  icon: 'run',
  target: { view: 'appareils', label: 'Brancher mon tapis' },
} satisfies CatalogEntry;
