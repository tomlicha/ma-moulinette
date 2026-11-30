import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Un accueil refait',
  text: "Parcours en vignettes, séances détaillées : tout se choisit sans ouvrir de fenêtre.",
  icon: 'home',
  art: 'home',
  target: { view: 'accueil', label: "Voir l'accueil" },
} satisfies CatalogEntry;
