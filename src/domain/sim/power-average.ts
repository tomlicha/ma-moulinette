/** Moyenne glissante de la puissance (3 s par défaut, la convention des compteurs). `undefined` quand le capteur se tait. */
export class PowerAverage {
  private samples: { at: number; w: number }[] = [];

  constructor(private readonly windowMs = 3000) {}

  push(w: number, at: number) {
    this.samples.push({ at, w });
    this.trim(at);
  }

  /** `windowMs` : une fenêtre plus courte que celle du constructeur, pour une lecture plus vive (paliers courts). */
  value(now: number, windowMs = this.windowMs): number | undefined {
    this.trim(now);
    const recent = this.samples.filter((x) => now - x.at <= windowMs);
    if (!recent.length) return undefined;
    return Math.round(recent.reduce((s, x) => s + x.w, 0) / recent.length);
  }

  /** Oublie ce qui précède `at` : au changement de palier, les watts de l'ancien palier ne comptent plus. */
  dropBefore(at: number) {
    while (this.samples.length && this.samples[0]!.at <= at) this.samples.shift();
  }

  reset() {
    this.samples = [];
  }

  private trim(now: number) {
    while (this.samples.length && now - this.samples[0]!.at > this.windowMs) this.samples.shift();
  }
}
