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
/** Pas de la recherche d'une place hors du cap, en px. */
const STEP = 8;

/**
 * La place la plus au bord dans la direction `bearingDeg` (0 en haut, 90 à droite, 180 en bas) qui ne recouvre aucun
 * `obstacles`, pour un nom large de `labelW`. Si les panneaux barrent toute cette direction, la place libre la plus proche
 * du bord visé (le chevron tourné dit toujours le cap). Sans aucune place libre, les panneaux sont ignorés : mieux vaut un
 * chevron sur un panneau que pas de chevron.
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
  // Un peu sous le milieu : le haut de l'écran est pris par le panneau de puissance.
  const midX = width / 2;
  const midY = height * 0.56;

  /** Le chevron en (x, y), son nom au premier des `labels` libre ; rien si la place est prise. */
  const at = (x: number, y: number, boxes: readonly Box[], labels: readonly (readonly [number, number])[]): ChevronPlace | undefined => {
    if (!clear(x, y, CHEVRON, CHEVRON, boxes)) return undefined;
    const label = labels.find(([lx, ly]) => clear(x + lx, y + ly, labelW, LABEL_H, boxes));
    return label && { x, y, labelX: x + label[0], labelY: y + label[1] };
  };
  /** Le nom entre le chevron et le milieu de l'écran. */
  const inward = [-dx * across, -dy * LABEL_DY] as const;

  const onRay = (boxes: readonly Box[]): ChevronPlace | undefined => {
    for (let t = Math.max(width, height); t > 40; t -= 3) {
      const place = at(midX + dx * t, midY + dy * t, boxes, [inward]);
      if (place) return place;
    }
    return undefined;
  };

  /** La place libre la plus proche du point du bord que vise le cap. */
  const nearest = (): ChevronPlace | undefined => {
    const margin = EDGE + CHEVRON / 2;
    const reach = Math.min(
      (dx > 0 ? width - margin - midX : midX - margin) / Math.abs(dx),
      (dy > 0 ? height - margin - midY : midY - margin) / Math.abs(dy),
    );
    const aimX = midX + dx * reach;
    const aimY = midY + dy * reach;
    const around = [inward, [0, LABEL_DY], [0, -LABEL_DY], [-across, 0], [across, 0]] as const;
    let best: ChevronPlace | undefined;
    let bestD = Infinity;
    for (let x = margin; x <= width - margin; x += STEP) {
      for (let y = margin; y <= height - margin; y += STEP) {
        const d = Math.hypot(x - aimX, y - aimY);
        const place = d < bestD ? at(x, y, obstacles, around) : undefined;
        if (place) [best, bestD] = [place, d];
      }
    }
    return best;
  };

  return onRay(obstacles) ?? nearest() ?? onRay([]) ?? { x: midX, y: height / 2, labelX: midX, labelY: height / 2 - LABEL_DY };
}

/**
 * L'angle équivalent à `toDeg` le plus proche de `fromDeg` : une rotation animée prend ainsi le plus court. Un cap qui n'est
 * pas un nombre laisse l'angle tel quel : gardé, il rendrait tous les suivants illisibles et le chevron resterait dans le coin.
 */
export function turnTo(fromDeg: number, toDeg: number): number {
  if (!Number.isFinite(toDeg)) return fromDeg;
  return fromDeg + ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
}
