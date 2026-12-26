/** Distance de (x, z) au contour `shore`, en m : négative dans l'eau, positive sur la terre. */
export function shoreDistance(shore: readonly (readonly [number, number])[], x: number, z: number): number {
  let d2 = Infinity;
  let inside = false;
  for (let i = 0, j = shore.length - 1; i < shore.length; j = i++) {
    const ax = shore[j]![0];
    const az = shore[j]![1];
    const ex = shore[i]![0] - ax;
    const ez = shore[i]![1] - az;
    const len2 = ex * ex + ez * ez;
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / len2)) : 0;
    const dx = ax + ex * t - x;
    const dz = az + ez * t - z;
    d2 = Math.min(d2, dx * dx + dz * dz);
    if (az > z !== az + ez > z && x < ax + ((z - az) * ex) / ez) inside = !inside;
  }
  return inside ? -Math.sqrt(d2) : Math.sqrt(d2);
}

/**
 * Un contour dont les côtés sont calculés une fois : même distance que `shoreDistance`, au bit près, sans refaire pour
 * chaque point les différences et la longueur de chaque côté, ni passer par des paires imbriquées. Un lac se mesure en
 * des dizaines de milliers de points (la surface de l'eau, le relief, la couleur du sol).
 */
export class ShoreLine {
  private readonly ax: Float64Array;
  private readonly az: Float64Array;
  private readonly ex: Float64Array;
  private readonly ez: Float64Array;
  private readonly len2: Float64Array;
  /** Altitude (z) de la fin du côté : `az + ez`, telle que `shoreDistance` la compare. */
  private readonly bz: Float64Array;
  /** Boîte de chaque côté : si elle est plus loin que le meilleur côté trouvé, le côté ne peut pas le battre. */
  private readonly minX: Float64Array;
  private readonly maxX: Float64Array;
  private readonly minZ: Float64Array;
  private readonly maxZ: Float64Array;
  /** Le côté le plus proche du dernier point mesuré : les points se suivent de maille en maille, il l'est souvent encore. */
  private last = 0;

  constructor(shore: readonly (readonly [number, number])[]) {
    const n = shore.length;
    this.ax = new Float64Array(n);
    this.az = new Float64Array(n);
    this.ex = new Float64Array(n);
    this.ez = new Float64Array(n);
    this.len2 = new Float64Array(n);
    this.bz = new Float64Array(n);
    this.minX = new Float64Array(n);
    this.maxX = new Float64Array(n);
    this.minZ = new Float64Array(n);
    this.maxZ = new Float64Array(n);
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ax = shore[j]![0];
      const az = shore[j]![1];
      const ex = shore[i]![0] - ax;
      const ez = shore[i]![1] - az;
      this.ax[i] = ax;
      this.az[i] = az;
      this.ex[i] = ex;
      this.ez[i] = ez;
      this.len2[i] = ex * ex + ez * ez;
      this.bz[i] = az + ez;
      this.minX[i] = Math.min(ax, shore[i]![0]);
      this.maxX[i] = Math.max(ax, shore[i]![0]);
      this.minZ[i] = Math.min(az, shore[i]![1]);
      this.maxZ[i] = Math.max(az, shore[i]![1]);
    }
  }

  /** Distance de (x, z) au contour, en m : négative dans l'eau, positive sur la terre. */
  distance(x: number, z: number): number {
    const { ax, az, ex, ez, bz, minX, maxX, minZ, maxZ } = this;
    const n = ax.length;
    if (n === 0) return Infinity;
    // Le côté qui était le plus proche donne tout de suite un bon majorant : la plupart des autres sont plus loin que lui.
    let d2 = this.side2(this.last, x, z);
    let best = this.last;
    let inside = false;
    for (let i = 0; i < n; i++) {
      const b = az[i]!;
      if (b > z !== bz[i]! > z && x < ax[i]! + ((z - b) * ex[i]!) / ez[i]!) inside = !inside;
      // Plus loin (de la boîte du côté) que le meilleur trouvé, avec une marge qui couvre les arrondis : il ne le bat pas.
      const gx = x < minX[i]! ? minX[i]! - x : x > maxX[i]! ? x - maxX[i]! : 0;
      const gz = z < minZ[i]! ? minZ[i]! - z : z > maxZ[i]! ? z - maxZ[i]! : 0;
      if ((gx * gx + gz * gz) * (1 - 1e-9) > d2) continue;
      const s2 = this.side2(i, x, z);
      if (s2 < d2) {
        d2 = s2;
        best = i;
      }
    }
    this.last = best;
    return inside ? -Math.sqrt(d2) : Math.sqrt(d2);
  }

  /** Carré de la distance de (x, z) au côté `i`, calculé comme `shoreDistance`. */
  private side2(i: number, x: number, z: number): number {
    const a = this.ax[i]!;
    const b = this.az[i]!;
    const ux = this.ex[i]!;
    const uz = this.ez[i]!;
    const l2 = this.len2[i]!;
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - a) * ux + (z - b) * uz) / l2)) : 0;
    const dx = a + ux * t - x;
    const dz = b + uz * t - z;
    return dx * dx + dz * dz;
  }
}
