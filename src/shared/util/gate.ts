/** Un feu vert donné une fois : `opened` attend, `open` laisse passer, ensuite tout passe. */
export class Gate {
  private release!: () => void;
  readonly opened = new Promise<void>((ok) => (this.release = ok));

  open(): void {
    this.release();
  }
}
