import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Qui est en ligne, depuis le garage',
  text: 'Un bouton sur la porte du garage montre d’un toucher tous les coureurs en ligne, tes amis en tête.',
  icon: 'people',
  target: { view: 'accueil', label: 'Voir le garage' },
} satisfies CatalogEntry;
