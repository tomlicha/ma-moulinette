/**
 * Les noms des amis derrière la porte, posés sans se chevaucher (docs/superpowers/specs/2026-12-24-garage-tableau-porte-amis-design.md).
 * En pixels à l'écran ; aucun DOM : la vue mesure, cette règle place.
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** `cx` : milieu du nom ; `bottom` : son bas, au-dessus de la tête. */
export interface NameWish {
  cx: number;
  bottom: number;
  w: number;
  h: number;
}

export interface NameOptions {
  width: number;
  /** Le haut d'un nom ne monte pas plus haut : l'en-tête de l'accueil est là. */
  minTop: number;
  /** L'étiquette « Moi », que les noms évitent tant qu'ils ont la place au-dessus. */
  me?: Rect;
  /** Ce qu'aucun nom ne recouvre : l'enseigne. */
  avoid?: readonly Rect[];
  gap?: number;
}

/** Un nom s'écarte d'autant au plus : au-delà, il n'est plus sur son ami. */
const NUDGE_PX = 48;

export const shortName = (name: string): string => name.trim().split(/\s+/)[0] ?? '';

/** L'enseigne pend juste sous le haut de la porte ; au plus près des bords de l'écran. */
const SIGN_DROP_PX = 6;
const SIGN_MARGIN_PX = 8;

export interface SignOptions {
  width: number;
  /** Le haut du plus haut des noms voulus : l'enseigne pend au-dessus. */
  namesTop: number;
  /** Ce que l'en-tête de l'accueil montre : la marque, les pastilles, le menu. */
  header: readonly Rect[];
}

/**
 * L'enseigne au milieu du haut de la porte, remontée s'il le faut au-dessus des noms. À la hauteur de l'en-tête, elle se
 * glisse dans sa plus large place libre ; s'il n'y en a pas assez, elle pend sous lui. Toujours dans l'écran.
 */
export function placeSignBox(door: Rect, size: { w: number; h: number }, o: SignOptions): Rect {
  const bottom = Math.max(0, ...o.header.map((r) => r.y + r.h));
  let y = Math.max(SIGN_MARGIN_PX, Math.min(door.y + SIGN_DROP_PX, o.namesTop - size.h - 4));
  let room = { from: 0, to: o.width };
  if (y < bottom) {
    const free = widestGap(o.header, o.width);
    if (free.to - free.from >= size.w + 2 * SIGN_MARGIN_PX) room = free;
    else y = bottom + 4;
  }
  const x = Math.max(room.from + SIGN_MARGIN_PX, Math.min(door.x + door.w / 2 - size.w / 2, room.to - size.w - SIGN_MARGIN_PX));
  return { x, y, ...size };
}

/** Le bouton « Qui est en ligne » : à cheval sur le montant droit, au tiers de la hauteur, à côté des cyclistes. */
const ONLINE_DROP = 0.3;
const ONLINE_OVERHANG_PX = 48;

export function placeOnlineBox(door: Rect, size: { w: number; h: number }, o: { width: number; sign?: Rect | undefined }): Rect {
  const x = Math.min(door.x + door.w + ONLINE_OVERHANG_PX, o.width - SIGN_MARGIN_PX) - size.w;
  let y = door.y + door.h * ONLINE_DROP;
  const s = o.sign;
  // L'enseigne passe devant : le bouton descend dessous.
  if (s && x < s.x + s.w && s.x < x + size.w && y < s.y + s.h && s.y < y + size.h) y = s.y + s.h + 4;
  return { x, y, ...size };
}

/** La plus large place libre, en largeur, entre les éléments de l'en-tête et les bords. */
function widestGap(boxes: readonly Rect[], width: number): { from: number; to: number } {
  let best = { from: 0, to: 0 };
  let end = 0;
  for (const r of [...boxes].sort((a, b) => a.x - b.x).concat({ x: width, y: 0, w: 0, h: 0 })) {
    if (r.x - end > best.to - best.from) best = { from: end, to: r.x };
    end = Math.max(end, r.x + r.w);
  }
  return best;
}

export function placeNames(wishes: readonly (NameWish | null)[], o: NameOptions): { places: (Rect | null)[]; meLow: boolean } {
  const high = lay(wishes, o, o.me);
  if (!o.me || !high.sank) return { places: high.places, meLow: false };
  // Pas la place au-dessus : « Moi » descend, les noms reprennent la hauteur. Si cela ne libère rien (l'enseigne), il reste.
  const freed = lay(wishes, o, undefined);
  return freed.sank ? { places: high.places, meLow: false } : { places: freed.places, meLow: true };
}

/** `sank` : un nom a dû descendre sous sa place. */
function lay(wishes: readonly (NameWish | null)[], o: NameOptions, me: Rect | undefined): { places: (Rect | null)[]; sank: boolean } {
  const gap = o.gap ?? 4;
  const taken: Rect[] = [...(o.avoid ?? []), ...(me ? [me] : [])];
  const places: (Rect | null)[] = wishes.map(() => null);
  let sank = false;
  const hits = (r: Rect) => taken.filter((t) => r.x < t.x + t.w + gap && t.x < r.x + r.w + gap && r.y < t.y + t.h && t.y < r.y + r.h);
  const order = wishes.map((w, k) => ({ w, k })).filter((e): e is { w: NameWish; k: number } => !!e.w);
  for (const { w, k } of order.sort((a, b) => a.w.cx - b.w.cx)) {
    const clamp = (x: number) => Math.max(0, Math.min(x, o.width - w.w));
    const wanted: Rect = { x: clamp(w.cx - w.w / 2), y: Math.max(o.minTop, w.bottom - w.h), w: w.w, h: w.h };
    let r = wanted;
    // D'abord un pas de côté, vers la droite (les voisins de gauche sont déjà posés).
    const beside = hits(r);
    if (beside.length) {
      const x = clamp(Math.max(...beside.map((t) => t.x + t.w + gap)));
      const nudged = { ...r, x };
      if (x - wanted.x <= NUDGE_PX && !hits(nudged).length) r = nudged;
    }
    // Sinon par-dessus, tant qu'on reste sous l'en-tête ; en dernier, par-dessous.
    for (let h = hits(r); h.length; h = hits(r)) {
      const y = Math.min(...h.map((t) => t.y)) - w.h - gap;
      if (y < o.minTop) {
        r = wanted;
        for (let low = hits(r); low.length; low = hits(r)) r = { ...r, y: Math.max(...low.map((t) => t.y + t.h)) + gap };
        sank = true;
        break;
      }
      r = { ...r, y };
    }
    taken.push(r);
    places[k] = r;
  }
  return { places, sank };
}
