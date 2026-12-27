import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Tes chiffres de course, mieux rangés',
  text: 'La cible s’affiche juste à côté de ta puissance, et ta vitesse garde sa place en séance comme en sortie libre.',
  icon: 'layers',
  target: { view: 'sortie', label: 'Aller rouler' },
} satisfies CatalogEntry;
