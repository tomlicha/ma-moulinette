import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Ton Zwift Cog a sa place au garage',
  text: 'Si tu roules avec un Zwift Cog, touche « J’ai un Zwift Cog » en haut du garage : plateau et manette Click se règlent alors sur l’affiche de ton trainer, et la manette se reconnecte seule quand le navigateur le permet. Sans Cog, rien ne change.',
  icon: 'layers',
  target: { view: 'appareils', label: 'Ouvrir le garage' },
} satisfies CatalogEntry;
