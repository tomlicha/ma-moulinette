/**
 * Le rideau de la porte du garage et ce qu'on voit derrière (docs/design/accueil-garage.md). Des règles seules, testées
 * sans moteur de rendu.
 */

/**
 * La porte pendant un départ (docs/superpowers/specs/2026-12-08-porte-sur-le-monde-design.md). `off` : le dehors
 * générique et son éblouissement. `closed` : le rideau descend et reste baissé. `open` : il se lève sur ce qui est dessous
 * (la route, dans le canevas d'en dessous) : fond et ouverture transparents.
 */
export type PortalState = 'off' | 'closed' | 'open';

/** Où va le rideau : levé (1), sauf quand le départ le retient baissé (0) le temps que le monde soit prêt. */
export const doorTarget = (portal: PortalState, departing: boolean): 0 | 1 => (portal === 'closed' && departing ? 0 : 1);

/** Le dehors générique se dessine : tant que le rideau n'a pas fini de descendre, et jamais sur la route. */
export const outsideShown = (portal: PortalState, lift: number): boolean => portal === 'off' || (portal === 'closed' && lift > 0);
