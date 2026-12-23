/** Dénivelé positif cumulé à partir des altitudes successives de la sortie. */
export class ClimbCounter {
  private last: number | undefined;
  total = 0;

  add(altitudeM: number) {
    if (this.last !== undefined && altitudeM > this.last) this.total += altitudeM - this.last;
    this.last = altitudeM;
  }

  /** Le trajet est déplacé : l'écart avec la dernière altitude n'est pas une montée. Le total reste. */
  jump() {
    this.last = undefined;
  }

  reset() {
    this.last = undefined;
    this.total = 0;
  }
}

/** Dénivelé positif d'échantillons enregistrés ; `relocated` marque le premier pris après un trajet déplacé. */
export function recordedClimbM(samples: readonly { altitudeM?: number; relocated?: boolean }[]): number {
  const climb = new ClimbCounter();
  for (const s of samples) {
    if (s.relocated) climb.jump();
    if (s.altitudeM !== undefined) climb.add(s.altitudeM);
  }
  return climb.total;
}
