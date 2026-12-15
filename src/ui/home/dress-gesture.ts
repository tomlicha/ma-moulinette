/** Un appui de moins que ça (px) est un toucher ; au-delà, un glissement. */
const TAP_PX = 6;
/** Glisser : un degré par pixel, comme le miroir du vestiaire (`ClosetTurn`). */
const PER_PIXEL = 1;

/**
 * Au vestiaire du garage, ce que veut dire un doigt (ou la souris enfoncée) sur la scène : glisser tourne le personnage,
 * un toucher bref hors de lui ferme le vestiaire. Un seul doigt à la fois.
 */
export class DressGesture {
  private held: { pointer: number; x0: number; y0: number; x: number; moved: boolean } | undefined;

  press(pointer: number, x: number, y: number): void {
    this.held ??= { pointer, x0: x, y0: y, x, moved: false };
  }

  /** Les degrés à ajouter à la rotation du personnage. */
  move(pointer: number, x: number, y: number): number {
    const h = this.held;
    if (h?.pointer !== pointer) return 0;
    if (!h.moved && Math.hypot(x - h.x0, y - h.y0) < TAP_PX) return 0;
    h.moved = true;
    const delta = (x - h.x) * PER_PIXEL;
    h.x = x;
    return delta;
  }

  /** `close` : un toucher bref hors du personnage. */
  release(pointer: number, x: number, y: number, onRider: boolean): 'close' | null {
    const h = this.held;
    if (h?.pointer !== pointer) return null;
    this.held = undefined;
    const tap = !h.moved && Math.hypot(x - h.x0, y - h.y0) < TAP_PX;
    return tap && !onRider ? 'close' : null;
  }

  cancel(): void {
    this.held = undefined;
  }
}
