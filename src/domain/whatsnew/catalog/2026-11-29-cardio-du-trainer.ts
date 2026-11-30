import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Le cardio qui passe par ton home trainer',
  text: 'Si ta ceinture est reliée à ton home trainer, ton cardio arrive avec lui, même en pilotage Wahoo ou Tacx, et l’écran Appareils te confirme qu’il n’y a rien d’autre à connecter.',
  icon: 'sync',
  target: { view: 'appareils', label: 'Voir mes appareils' },
} satisfies CatalogEntry;
