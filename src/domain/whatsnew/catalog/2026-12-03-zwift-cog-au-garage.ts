import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Ton Zwift Cog a sa place au garage',
  text: 'Plateau et manette Click se règlent sur l’affiche de ton trainer, tu essaies les boutons avant de rouler, et la manette se reconnecte seule quand le navigateur le permet.',
  icon: 'layers',
  target: { view: 'appareils', label: 'Ouvrir le garage' },
} satisfies CatalogEntry;
