/**
 * Définition plafonnée pour les scénarios de bout en bout (tools/e2e/lib.cjs) : sans carte graphique, une image de la vue 3D
 * se calcule au processeur, pixel par pixel. En développement seulement ; chez le cycliste, rien ne change.
 */
const testCap = (): number | undefined =>
  import.meta.env.DEV ? (globalThis as { __moulinettePixelRatio?: number }).__moulinettePixelRatio : undefined;

/** Toute densité demandée ensuite à `renderer` (lancement, résolution dynamique, départ du garage) reste sous le plafond. */
export function capPixelRatio(renderer: { setPixelRatio(ratio: number): void }, cap = testCap()): void {
  if (cap === undefined) return;
  const set = renderer.setPixelRatio.bind(renderer);
  renderer.setPixelRatio = (ratio) => set(Math.min(ratio, cap));
}
