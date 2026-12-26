import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Un peloton qui vit',
  text: 'En séance de groupe, vous vous relayez : on roule serré en récupération et la file s’étire à l’effort.',
  icon: 'route',
  target: { view: 'sortie', label: 'Ouvrir la sortie' },
} satisfies CatalogEntry;
