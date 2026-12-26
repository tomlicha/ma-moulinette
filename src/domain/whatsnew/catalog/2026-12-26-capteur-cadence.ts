import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Ajoute un capteur de cadence',
  text: 'Ton home trainer ne mesure pas la cadence ? Ajoute un capteur depuis ton garage : elle s’affiche pendant ta sortie.',
  icon: 'route',
  target: { view: 'appareils', label: 'Ouvrir le garage' },
} satisfies CatalogEntry;
