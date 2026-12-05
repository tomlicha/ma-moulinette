/** La barre de chargement du garage (index.html, home.css) : son avancement et l'étape d'atelier en cours. Une Vue. */
export class GarageLoadingView {
  private readonly bar: HTMLElement;
  private readonly step: HTMLElement;

  constructor(private readonly root: HTMLElement) {
    this.bar = root.querySelector<HTMLElement>('[role="progressbar"]')!;
    this.step = root.querySelector<HTMLElement>('.garage-loading-step')!;
  }

  show(done: number, step: string): void {
    this.root.hidden = false;
    if (this.step.textContent !== step) this.step.textContent = step;
    this.bar.style.setProperty('--p', String(done));
    this.bar.setAttribute('aria-valuenow', String(Math.round(done * 100)));
  }

  hide(): void {
    this.root.hidden = true;
  }
}
