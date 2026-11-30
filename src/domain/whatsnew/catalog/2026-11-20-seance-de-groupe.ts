import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Séance de groupe',
  text: 'Lance une séance à plusieurs : tout le monde part ensemble et reste groupé sur la route, quelle que soit la puissance de chacun, à l’allure du créateur. Aux carrefours, c’est lui qui choisit.',
  icon: 'people',
  target: { view: 'accueil', label: 'Voir les groupes' },
} satisfies CatalogEntry;
