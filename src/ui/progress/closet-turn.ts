/** Ce qu'une flèche fait tourner : huit appuis font le tour. */
const STEP = 45;
/** Glisser : un degré par pixel, un écran de téléphone fait le tour. */
const PER_PIXEL = 1;

/** L'angle du coureur du vestiaire, à partir des gestes (doigt, souris enfoncée, flèches). 0 : de trois quarts. */
export class ClosetTurn {
  degrees = 0;
  private held: { pointer: number; x: number } | undefined;

  constructor(private readonly onTurn: (degrees: number) => void) {}

  press(pointer: number, x: number) {
    this.held ??= { pointer, x };
  }

  move(pointer: number, x: number) {
    if (this.held?.pointer !== pointer) return;
    this.by((x - this.held.x) * PER_PIXEL);
    this.held.x = x;
  }

  release(pointer: number) {
    if (this.held?.pointer === pointer) this.held = undefined;
  }

  /** -1 : vers la gauche, 1 : vers la droite. */
  step(direction: -1 | 1) {
    this.by(direction * STEP);
  }

  reset() {
    this.degrees = 0;
    this.held = undefined;
  }

  private by(delta: number) {
    this.degrees = (((this.degrees + delta) % 360) + 360) % 360;
    this.onTurn(this.degrees);
  }
}
