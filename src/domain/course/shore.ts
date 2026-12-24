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
