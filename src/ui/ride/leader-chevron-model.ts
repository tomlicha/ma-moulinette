/** Où poser le chevron qui montre le meneur hors champ. Règles pures, en pixels CSS de la vue. */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ChevronPlace {
  /** Centre du chevron. */
  x: number;
  y: number;
  /** Centre du nom et de la distance, entre le chevron et le milieu de l'écran. */
  labelX: number;
  labelY: number;
}

/** Place gardée libre pour le chevron, et pour son nom, en px. */
const CHEVRON = 46;
const LABEL_W = 58;
const LABEL_H = 34;
/** Écart entre les centres du chevron et de son nom : au moins cela en travers (plus pour un long nom), cela en hauteur. */
const LABEL_DX = 52;
const LABEL_DY = 44;
const EDGE = 8;
const GAP = 5;

/**
 * La place la plus au bord dans la direction `bearingDeg` (0 en haut, 90 à droite, 180 en bas) qui ne recouvre aucun
 * `obstacles`, pour un nom large de `labelW`. Sans aucune place libre, les panneaux sont ignorés : mieux vaut un chevron sur un panneau que pas de chevron.
 */
export function placeChevron(bearingDeg: number, width: number, height: number, obstacles: readonly Box[], labelW = LABEL_W): ChevronPlace {
  const clear = (cx: number, cy: number, w: number, h: number, boxes: readonly Box[]) =>
    cx - w / 2 >= EDGE &&
    cy - h / 2 >= EDGE &&
    cx + w / 2 <= width - EDGE &&
    cy + h / 2 <= height - EDGE &&
    !boxes.some((b) => cx + w / 2 > b.x - GAP && cx - w / 2 < b.x + b.w + GAP && cy + h / 2 > b.y - GAP && cy - h / 2 < b.y + b.h + GAP);
  const dx = Math.sin((bearingDeg * Math.PI) / 180);
  const dy = -Math.cos((bearingDeg * Math.PI) / 180);
  const across = Math.max(LABEL_DX, CHEVRON / 2 + labelW / 2 + GAP);
  for (const boxes of [obstacles, []]) {
    for (let t = Math.max(width, height); t > 40; t -= 3) {
      // Un peu sous le milieu : le haut de l'écran est pris par le panneau de puissance.
      const x = width / 2 + dx * t;
      const y = height * 0.56 + dy * t;
      const labelX = x - dx * across;
      const labelY = y - dy * LABEL_DY;
      if (clear(x, y, CHEVRON, CHEVRON, boxes) && clear(labelX, labelY, labelW, LABEL_H, boxes)) return { x, y, labelX, labelY };
    }
  }
  return { x: width / 2, y: height / 2, labelX: width / 2, labelY: height / 2 - LABEL_DY };
}

/** L'angle équivalent à `toDeg` le plus proche de `fromDeg` : une rotation animée prend ainsi le plus court. */
export function turnTo(fromDeg: number, toDeg: number): number {
  return fromDeg + ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
}
