import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Ta manette Zwift Click change les vitesses',
  text: 'Avec un Zwift Cog, connecte ton Click depuis le menu de la sortie : ses boutons + et − passent les vitesses sans lâcher le guidon.',
  icon: 'layers',
  target: { view: 'sortie', label: 'Aller à la sortie' },
} satisfies CatalogEntry;
