import { liftIcon } from '../../../domain/course/network-map';
import { MAP_SPOTS, type MapFrame } from '../../../domain/course/world-map';
import { AUTUMN, BROADLEAF, CONIFER, balloon, house, leaf, mountain, pine, royal, sailboat, tower, windmill } from './sprites';
import { closest, n, seeded } from './svg';

/** Les tracés des parcours posés dans le cadre, par identifiant. */
export type Routes = Record<string, [number, number][]>;

type Point = [number, number];

/** Les bulles de l'île du ciel : centre et rayon, en fractions du cadre. */
const PUFFS = [[0.475, 0.15, 0.125], [0.375, 0.17, 0.085], [0.575, 0.165, 0.09], [0.425, 0.085, 0.09], [0.525, 0.08, 0.095], [0.34, 0.07, 0.06], [0.615, 0.075, 0.065], [0.47, 0.235, 0.075], [0.4, 0, 0.09], [0.55, 0, 0.09], [0.475, -0.01, 0.09]] as const;

/** Les zones que la neige couvre en hiver, comme dans le jeu : Mont-Tremblant et Montréal. */
const snowyAt = (fx: number, fy: number) => (fx > 0.72 && fy < 0.62) || ((fx - 0.645) / 0.13) ** 2 + ((fy - 0.8) / 0.18) ** 2 < 1;

/**
 * Le monde sous les parcours : sols, eau, chemins, île du ciel et son ascenseur, relief, villages et forêts. Il ne dépend
 * que du cadre, des tracés (pour ne rien planter dessus) et de la saison : le choix d'un parcours ne le redessine pas.
 */
export function drawDecor(frame: MapFrame, routes: Routes, { winter }: { winter: boolean }): string {
  const { width: W, height: H, unit: u, bleed } = frame;
  // La toile : le cadre et ses marges (encoche, fenêtre très large ou très carrée).
  const [VW, VH] = [W + 2 * bleed.x, H + 2 * bleed.y];
  const rnd = seeded();
  const X = (f: number) => f * W;
  const Y = (f: number) => f * H;
  const out: string[] = [];

  /* Courbe lisse fermée par une liste de points. */
  const smooth = (pts: Point[]) => {
    const mid = (p: Point, q: Point) => `${n((p[0] + q[0]) / 2)} ${n((p[1] + q[1]) / 2)}`;
    let d = `M${mid(pts[0]!, pts[1]!)}`;
    for (let i = 1; i <= pts.length; i++) {
      const p = pts[i % pts.length]!;
      d += ` Q${n(p[0])} ${n(p[1])} ${mid(p, pts[(i + 1) % pts.length]!)}`;
    }
    return `${d}Z`;
  };
  const blob = (fx: number, fy: number, rx: number, ry: number, k: number, wobble: number) =>
    smooth(
      Array.from({ length: k }, (_, i): Point => {
        const a = (i / k) * 2 * Math.PI;
        const r = 1 - wobble / 2 + rnd() * wobble;
        return [X(fx) + Math.cos(a) * X(rx) * r, Y(fy) + Math.sin(a) * Y(ry) * r];
      }),
    );
  const area = (fx: number, fy: number, rx: number, ry: number, fill: string, o = 1, k = 14, wobble = 0.3) =>
    out.push(`<path d="${blob(fx, fy, rx, ry, k, wobble)}" fill="${fill}" opacity="${o}"/>`);

  out.push(`<defs>
    <linearGradient id="wm-land" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#BFD98F"/><stop offset="1" stop-color="#97C16B"/></linearGradient>
    <linearGradient id="wm-sky" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${n(Y(0.35))}"><stop offset="0" stop-color="#14163F"/><stop offset=".65" stop-color="#2C2F72"/><stop offset="1" stop-color="#6A5AAE"/></linearGradient>
    <linearGradient id="wm-lake" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5FB4DE"/><stop offset="1" stop-color="#8FD0EC"/></linearGradient>
    </defs><rect x="${-bleed.x}" y="${-bleed.y}" width="${VW}" height="${VH}" fill="url(#wm-land)"/>`);

  // Sols : les champs, puis les régions (alpage, automne, Laurentides, ville).
  for (let i = 0; i < 34; i++) area(rnd(), rnd(), 0.03 + rnd() * 0.05, 0.04 + rnd() * 0.07, ['#AFD07C', '#C9DF97', '#A3C873', '#D3DC8E'][Math.floor(rnd() * 4)]!, 0.7, 10, 0.45);
  area(0.12, 0.3, 0.2, 0.31, '#C3C9A8');
  area(0.11, 0.22, 0.15, 0.22, '#D5D2C4');
  area(0.09, 0.15, 0.1, 0.13, '#EDEDEA');
  area(0.455, 0.53, 0.18, 0.25, '#DDBE62', 0.75);
  area(0.455, 0.53, 0.12, 0.17, '#E3AE50', 0.55);
  area(0.86, 0.24, 0.17, 0.25, winter ? '#E3EDF3' : '#9CC48C');
  area(0.89, 0.16, 0.11, 0.15, winter ? '#F4F8FB' : '#B7D2AE');
  area(0.645, 0.8, 0.1, 0.15, winter ? '#EEF3F7' : '#D9D3C2', 0.95, 16, 0.25);

  // Eau : la rivière et les lacs, avec leur berge.
  const river = `M${-bleed.x - 20} ${n(Y(0.93))} L -20 ${n(Y(0.93))} C ${n(X(0.18))} ${n(Y(0.87))}, ${n(X(0.3))} ${n(Y(0.99))}, ${n(X(0.5))} ${n(Y(0.945))} S ${n(X(0.66))} ${n(Y(0.9))}, ${n(X(0.74))} ${n(Y(0.945))} S ${n(X(0.92))} ${n(Y(0.88))}, ${n(W + 20)} ${n(Y(0.72))} L ${W + bleed.x + 20} ${n(Y(0.72))}`;
  out.push(`<path d="${river}" fill="none" stroke="#E9DDA8" stroke-width="${n(27 * u)}"/><path d="${river}" fill="none" stroke="#72C0E4" stroke-width="${n(19 * u)}"/><path d="${river}" fill="none" stroke="#B9E4F6" stroke-width="${n(3 * u)}" stroke-dasharray="${n(18 * u)} ${n(46 * u)}" stroke-linecap="round"/>`);
  const lake = (fx: number, fy: number, rx: number, ry: number) => {
    const d = blob(fx, fy, rx, ry, 12, 0.22);
    out.push(`<path d="${d}" fill="none" stroke="#E9DDA8" stroke-width="${n(14 * u)}"/><path d="${d}" fill="url(#wm-lake)" stroke="#EAF7FC" stroke-width="${n(2.5 * u)}"/>`);
    for (let i = 0; i < 7; i++) {
      const x = X(fx + (rnd() - 0.5) * rx * 1.1);
      const y = Y(fy + (rnd() - 0.5) * ry * 1.1);
      out.push(`<path d="M${n(x - 8 * u)} ${n(y)} q${n(4 * u)} ${n(-4 * u)} ${n(8 * u)} 0 t${n(8 * u)} 0" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="${n(1.6 * u)}"/>`);
    }
  };
  lake(0.345, 0.775, 0.062, 0.092);
  lake(0.955, 0.43, 0.045, 0.055);

  // Chemins de liaison entre les zones, sous tout le reste.
  const near = (id: string, fx: number, fy: number) => closest(routes[id]!, X(fx), Y(fy));
  const velodrome: Point = [X(MAP_SPOTS.velodrome!.center[0]), Y(MAP_SPOTS.velodrome!.center[1])];
  const link = (a: Point, b: Point, fx: number, fy: number) => {
    const d = `M${n(a[0])} ${n(a[1])} Q${n(X(fx))} ${n(Y(fy))} ${n(b[0])} ${n(b[1])}`;
    out.push(`<path d="${d}" fill="none" stroke="#B49B6C" stroke-width="${n(9 * u)}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#F6EBCB" stroke-width="${n(5.5 * u)}" stroke-linecap="round"/>`);
  };
  link(near('col', 0.3, 0.55), near('alpe-dhuez', 0.3, 0.55), 0.29, 0.66);
  link(near('col', 0.6, 0.55), velodrome, 0.56, 0.52);
  link(velodrome, near('tremblant', 0.75, 0.5), 0.71, 0.57);
  link(near('col', 0.55, 0.7), near('montreal', 0.6, 0.66), 0.57, 0.62);
  link(near('col', 0.4, 0.7), near('rive', 0.38, 0.69), 0.405, 0.66);

  // L'île du ciel : une nuit posée sur des nuages, qui flotte au-dessus du pays.
  const puffs = (dy: number, grow: number, fill: string, o = 1) =>
    `<g fill="${fill}" opacity="${o}">${PUFFS.map(([fx, fy, r]) => `<circle cx="${n(X(fx))}" cy="${n(Y(fy) + dy)}" r="${n(X(r) * 0.66 + grow)}"/>`).join('')}</g>`;
  out.push(puffs(22 * u, 4 * u, '#3D5A2A', 0.22), puffs(0, 11 * u, '#F4F2FF'), puffs(0, 3 * u, '#B9B2EA'), puffs(0, -5 * u, 'url(#wm-sky)'));
  const inSky = (x: number, y: number, margin = 0) => PUFFS.some(([fx, fy, r]) => (x - X(fx)) ** 2 + (y - Y(fy)) ** 2 < (X(r) * 0.66 + margin) ** 2);
  for (let i = 0; i < 260; i++) {
    const x = X(0.28 + rnd() * 0.39);
    const y = Y(rnd() * 0.33);
    if (inSky(x, y, -14 * u)) out.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${n((0.5 + rnd()) * u + 0.2)}" fill="#fff" opacity="${n(0.35 + rnd() * 0.65)}"/>`);
  }
  out.push(`<g transform="translate(${n(X(0.605))} ${n(Y(0.085))}) scale(${n(u)})"><circle r="17" fill="#FFF3BF"/><circle cx="7" cy="-5" r="15" fill="#22255C"/></g>`);

  // L'ascenseur céleste : un rai de lumière entre le Col et le ciel.
  const up = near('arc-en-ciel', 0.44, 0.3);
  const down = near('col', 0.41, 0.42);
  const beam = `M${n(down[0])} ${n(down[1])} L${n(up[0])} ${n(up[1])}`;
  out.push(`<path d="${beam}" stroke="#FFF3BF" stroke-width="${n(20 * u)}" opacity=".35" stroke-linecap="round"/><path d="${beam}" stroke="#FFF9DB" stroke-width="${n(9 * u)}" opacity=".75" stroke-linecap="round"/><path d="${beam}" stroke="#fff" stroke-width="${n(3 * u)}" stroke-dasharray="${n(2 * u)} ${n(9 * u)}" stroke-linecap="round"/>`);
  const liftAt: Point = [down[0] + (up[0] - down[0]) * 0.36, down[1] + (up[1] - down[1]) * 0.36];

  /* Le décor debout, dessiné du fond vers l'avant. */
  const sprites: { x: number; y: number; svg: string }[] = [];
  const add = (x: number, y: number, svg: string, s = u) => sprites.push({ x, y, svg: `<g transform="translate(${n(x)} ${n(y)}) scale(${n(s)})">${svg}</g>` });
  /** Posé à un endroit du cadre : il y prend la neige si la zone l'a. */
  const place = (fx: number, fy: number, svg: (snow: boolean) => string, s = u) => add(X(fx), Y(fy), svg(winter && snowyAt(fx, fy)), s);

  // Les montagnes de l'Oisans, puis des Laurentides et leurs pistes.
  for (const [fx, fy, w, h] of [[0.035, 0.235, 130, 100], [0.095, 0.175, 180, 135], [0.17, 0.195, 140, 104], [0.235, 0.265, 100, 70], [0.025, 0.42, 95, 72], [0.255, 0.43, 78, 54], [0.05, 0.62, 90, 62]] as const)
    add(X(fx), Y(fy), mountain(w, h, '#A7B0C4', '#7A839E'));
  const [green, greenDark] = winter ? ['#E8F0F5', '#C4D5E0'] : ['#86B87B', '#629562'];
  add(X(0.875), Y(0.19), mountain(170, 108, winter ? green : '#79AD72', winter ? greenDark : '#568A58'));
  add(X(0.955), Y(0.21), mountain(130, 84, green, greenDark));
  add(X(0.8), Y(0.12), mountain(100, 62, green, greenDark, false));
  add(X(0.875), Y(0.191), `<path d="M-2 -88 Q-22 -50 -30 -6 M4 -86 Q14 -52 8 -6" stroke="${winter ? '#9DB4C4' : '#fff'}" stroke-width="4" fill="none" stroke-linecap="round"/>`);
  // Le mont Royal, les tours de Montréal, les villages.
  place(0.655, 0.7, royal);
  for (const [fx, fy, h, body, side] of [[0.565, 0.845, 34, '#A5B4CC', '#8091AF'], [0.583, 0.872, 52, '#8FA3C4', '#6C80A3'], [0.69, 0.835, 46, '#C9B8A8', '#A8968A'], [0.706, 0.862, 68, '#8FA3C4', '#6C80A3'], [0.723, 0.848, 38, '#D8B08C', '#B48E6C'], [0.6, 0.9, 28, '#C9B8A8', '#A8968A'], [0.685, 0.9, 30, '#A5B4CC', '#8091AF']] as const)
    place(fx, fy, (snow) => tower(h, body, side, snow));
  for (const [fx, fy] of [[0.392, 0.4], [0.41, 0.385], [0.555, 0.665]] as const) place(fx, fy, (snow) => house('#FFF4DC', '#C92A2A', snow));
  for (const [fx, fy] of [[0.765, 0.5], [0.785, 0.515], [0.748, 0.525]] as const) place(fx, fy, (snow) => house('#FFF4DC', '#2B8A3E', snow));
  for (const [fx, fy] of [[0.2, 0.615], [0.218, 0.64]] as const) place(fx, fy, (snow) => house('#EFE3CF', '#495057', snow));
  add(X(0.535), Y(0.625), windmill, u * 1.1);
  add(X(0.348), Y(0.765), sailboat);
  add(X(0.646), Y(0.152), balloon);

  // Forêts en bosquets, loin des routes, des pastilles, de l'eau et de la ville.
  const onRoutes = Object.values(routes).flat();
  // Les pastilles des seuls parcours montrés : à vélo, rien ne s'écarte pour le stade.
  const pins = Object.keys(routes).map((id): Point => [X(MAP_SPOTS[id]!.pin[0]), Y(MAP_SPOTS[id]!.pin[1])]);
  const onRoad = (x: number, y: number, r: number) => onRoutes.some((p) => (p[0] - x) ** 2 + (p[1] - y + 8 * u) ** 2 < (r * u) ** 2);
  const free = (x: number, y: number) => {
    const fx = x / W;
    const fy = y / H;
    if (onRoad(x, y, 21) || inSky(x, y, 24 * u)) return false;
    if (pins.some((p) => Math.abs(p[0] - x) < 72 * u && Math.abs(p[1] - y) < 70 * u)) return false;
    if (((fx - 0.345) / 0.08) ** 2 + ((fy - 0.785) / 0.12) ** 2 < 1 || ((fx - 0.955) / 0.065) ** 2 + ((fy - 0.44) / 0.085) ** 2 < 1) return false;
    if (((fx - 0.645) / 0.11) ** 2 + ((fy - 0.8) / 0.16) ** 2 < 1) return false;
    if (Math.abs(fy - 0.93) < 0.05 && fx < 0.8) return false;
    if (fx > 1 && Math.abs(fy - 0.72) < 0.06) return false;
    return !sprites.some((s) => Math.abs(s.x - x) < 34 * u && Math.abs(s.y - 14 * u - y) < 34 * u);
  };
  const autumn = () => AUTUMN[Math.floor(rnd() * AUTUMN.length)]!;
  const grove = (gx: number, gy: number) => {
    const count = 3 + Math.floor(rnd() * 10);
    const inMaples = gx / W > 0.27 && gx / W < 0.66 && gy / H > 0.33 && gy / H < 0.72;
    const conifer = !inMaples && (gx / W < 0.3 || gx / W > 0.72 ? rnd() < 0.85 : rnd() < 0.25);
    for (let i = 0; i < count; i++) {
      const x = gx + (rnd() - 0.5) * 70 * u;
      const y = gy + (rnd() - 0.5) * 42 * u;
      if (!free(x, y)) continue;
      const snow = winter && snowyAt(x / W, y / H);
      const tree = inMaples ? leaf(autumn(), snow) : conifer ? pine(CONIFER, snow) : leaf(BROADLEAF, snow);
      add(x, y, tree, u * (0.75 + rnd() * 0.45));
    }
  };
  for (let g = 0; g < 150; g++) grove(rnd() * W, rnd() * H);
  // Les érables, serrés autour du Col.
  for (const [fx, fy] of [[0.4, 0.42], [0.53, 0.41], [0.39, 0.66], [0.52, 0.665], [0.57, 0.42], [0.3, 0.655], [0.555, 0.595], [0.455, 0.44], [0.44, 0.61], [0.5, 0.56]] as const)
    for (let i = 0; i < 7; i++) {
      const x = X(fx) + (rnd() - 0.5) * 92 * u;
      const y = Y(fy) + (rnd() - 0.5) * 54 * u;
      if (onRoad(x, y, 20) || inSky(x, y, 14 * u)) continue;
      add(x, y, leaf(autumn()), u * (0.7 + rnd() * 0.45));
    }
  // Les marges, boisées à la même densité : tirées après le reste, elles ne déplacent rien dans le cadre.
  const groves = (area: number) => Math.round((150 * area) / (W * H));
  for (let g = groves(bleed.x * VH); g > 0; g--) {
    grove(-rnd() * bleed.x, rnd() * VH - bleed.y);
    grove(W + rnd() * bleed.x, rnd() * VH - bleed.y);
  }
  for (let g = groves(bleed.y * W); g > 0; g--) {
    grove(rnd() * W, -rnd() * bleed.y);
    grove(rnd() * W, H + rnd() * bleed.y);
  }
  sprites.sort((a, b) => a.y - b.y);
  out.push(...sprites.map((s) => s.svg));
  out.push(`<g transform="translate(${n(liftAt[0])} ${n(liftAt[1])}) scale(${n(1.15 * u)})">${liftIcon(1)}</g>`);

  return `<svg width="${VW}" height="${VH}" viewBox="${-bleed.x} ${-bleed.y} ${VW} ${VH}" aria-hidden="true">${out.join('')}</svg>`;
}
