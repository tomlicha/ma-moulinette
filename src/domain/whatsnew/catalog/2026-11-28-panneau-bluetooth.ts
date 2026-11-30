import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Bluetooth éteint ? On te dit quoi faire',
  text: 'Si le Bluetooth est éteint ou bloqué, l’écran Appareils te guide pas à pas et, sur Mac et Windows, ouvre les réglages pour toi.',
  icon: 'sync',
  target: { view: 'appareils', label: 'Voir mes appareils' },
} satisfies CatalogEntry;
