/** Un rectangle à l'écran, en pixels CSS. */
export interface ScreenRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Ce que le découpage demande à un moteur de rendu three.js. */
export interface ClippableRenderer {
  setScissor(x: number, y: number, width: number, height: number): void;
  setScissorTest(on: boolean): void;
  domElement: { dataset: DOMStringMap; getBoundingClientRect(): { left: number; top: number } };
}

/**
 * Ne dessine que `clip` (en pixels de la fenêtre), ou tout le canevas sans lui. Les pixels hors du rectangle ne sont pas
 * calculés. Le canevas porte le rectangle en `data-clip`, pour les scénarios de bout en bout.
 */
export function clipCanvas(renderer: ClippableRenderer, clip: ScreenRect | undefined): void {
  renderer.setScissorTest(!!clip);
  if (!clip) {
    delete renderer.domElement.dataset.clip;
    return;
  }
  const at = renderer.domElement.getBoundingClientRect();
  const [x, y] = [clip.x - at.left, clip.y - at.top];
  renderer.setScissor(x, y, clip.w, clip.h);
  renderer.domElement.dataset.clip = `${x},${y},${clip.w},${clip.h}`;
}
