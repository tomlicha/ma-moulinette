export interface Point {
  x: number;
  y: number;
}

/** Le `matrix3d` CSS de la perspective qui envoie les quatre points `from` sur les quatre points `to` (même ordre). */
export function quadToQuad(from: Point[], to: Point[]): string {
  // x' = (a x + b y + c) / (g x + h y + 1), y' = (d x + e y + f) / (g x + h y + 1) : huit équations, huit inconnues.
  const rows: number[][] = from.flatMap(({ x, y }, i) => {
    const { x: u, y: v } = to[i]!;
    return [
      [x, y, 1, 0, 0, 0, -x * u, -y * u, u],
      [0, 0, 0, x, y, 1, -x * v, -y * v, v],
    ];
  });
  for (let col = 0; col < 8; col++) {
    let best = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(rows[r]![col]!) > Math.abs(rows[best]![col]!)) best = r;
    [rows[col], rows[best]] = [rows[best]!, rows[col]!];
    const pivot = rows[col]!;
    for (const row of rows) {
      if (row === pivot) continue;
      const k = row[col]! / pivot[col]!;
      for (let c = col; c < 9; c++) row[c]! -= k * pivot[c]!;
    }
  }
  const [a, b, c, d, e, f, g, h] = rows.map((r, i) => r[8]! / r[i]!);
  return `matrix3d(${[a, d, 0, g, b, e, 0, h, 0, 0, 1, 0, c, f, 0, 1].join(',')})`;
}
