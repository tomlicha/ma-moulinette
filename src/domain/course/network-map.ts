import { locale, tr } from '../../shared/i18n/tr';
import { LabelPlacer, type LabelSpot } from './map-labels';
import type { CourseDef, CourseLeg, Edge, Landmark, NodeDef, RoadNetwork, SiteModel } from './network';

/**
 * Carte d'un réseau routier en SVG : le tracé en plan (nord en haut), les parcours en couleur, les carrefours avec leur
 * altitude, et le profil d'altitude de chaque boucle. Fonctions pures, sans DOM : elles produisent la planche de la
 * documentation (`npm run map`) et les cartes de l'écran de choix du parcours.
 */

const COLORS = {
  paper: '#F7F4EC',
  grid: '#E4DFD2',
  ink: '#14171A',
  muted: '#5B6470',
  road: '#B4B9C2',
  water: '#BFE3F2',
  shore: '#7DBBD8',
  roadCasing: '#FFFFFF',
  /** Un parcours par couleur, dans l'ordre du réseau ; au-delà on boucle. */
  courses: ['#C2410C', '#0F9F8F', '#6D4AFF', '#B8860B'],
  fill: ['#F9D9C6', '#C9EEE8', '#DDD5FF', '#F2E3B8'],
};

/** Pictogramme d'un lieu réel sur la carte ; les panneaux d'entrée de commune n'y figurent pas. */
const SITE_GLYPHS: Partial<Record<SiteModel, string>> = {
  church: '✝',
  chapel: '✝',
  cross: '✝',
  dome: '✝',
  tower: '▮',
  campus: '▮',
  viewpoint: '◭',
  monument: '★',
};

const FONT = "Barlow, 'Segoe UI', system-ui, -apple-system, sans-serif";

/** Largeur approximative d'un texte, en px : `em` est la chasse moyenne d'un caractère, en fraction de la taille. */
const textWidth = (s: string, size: number, em: number) => s.length * size * em;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n1 = (v: number) => (Math.round(v * 10) / 10).toString();
const fr = (v: number, digits = 1) => v.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });

interface Pt {
  x: number;
  y: number;
}

export interface MapOptions {
  /** `sheet` : la planche de la documentation (carte, légende, profils) ; `plan` : la carte seule. */
  layout?: 'sheet' | 'plan';
  /** Parcours à mettre en avant : seul le sien est en couleur franche, avec ses flèches et ses kilomètres. */
  selected?: string;
  /**
   * Textes : `none` (aucun, pour une miniature : traits et pastilles épaissis, routes non lissées), `nodes` (carrefours, kilomètres et
   * légende), `all` (en plus, les noms des routes).
   */
  labels?: 'none' | 'nodes' | 'all';
  /** Grossit les textes quand la carte sera vue bien plus petite que son dessin. */
  fontScale?: number;
  /** Pas d'échantillonnage des routes, en m : plus grand pour une miniature. */
  stepM?: number;
  /** Taille d'affichage du dessin, en pixels par unité du SVG, et plus petite taille de texte voulue à l'écran, en pixels. */
  pxPerUnit?: number;
  minTextPx?: number;
  /** Légende des parcours en haut à gauche du plan (oui par défaut) : retirée sur un téléphone, où elle couvrirait les lieux. */
  legend?: boolean;
}

export interface NetworkMap {
  svg: string;
  width: number;
  height: number;
}

interface CourseGeometry {
  course: CourseDef;
  color: string;
  fill: string;
  /** Les routes du parcours, une fois chacune. */
  edges: Edge[];
  /** Les routes dans l'ordre et le sens de marche (le retour d'un aller-retour compris). */
  legs: CourseLeg[];
  lengthM: number;
  climbM: number;
  maxGradePct: number;
}

function geometryOf(network: RoadNetwork, course: CourseDef, index: number): CourseGeometry {
  const legs = network.courseLegs(course);
  const edges = [...new Set(legs.map((l) => l.edge))];
  const stats = network.courseStats(course);
  let maxGradePct = 0;
  // La « pente » d'un ascenseur n'en est pas une : on ne la pédale pas.
  for (const { edge: e, forward } of legs) {
    if (!e.isLift) for (let s = 0; s <= e.lengthM; s += 5) maxGradePct = Math.max(maxGradePct, (forward ? 1 : -1) * e.gradePctAt(s));
  }
  return {
    course,
    color: COLORS.courses[index % COLORS.courses.length]!,
    fill: COLORS.fill[index % COLORS.fill.length]!,
    edges,
    legs,
    lengthM: stats.lengthM,
    climbM: stats.climbM,
    maxGradePct,
  };
}

export interface CourseOutline {
  /** La boucle en plan, dans l'ordre et le sens de marche (le retour d'un aller-retour compris). */
  points: { x: number; z: number }[];
  lengthM: number;
  climbM: number;
  maxGradePct: number;
}

/** Le tracé d'un parcours et ses chiffres : ce que la carte des parcours dessine et annonce. */
export function courseOutline(all: RoadNetwork, courseId: string, stepM = 40): CourseOutline {
  const network = all.worldOf(courseId);
  const course = network.course(courseId)!;
  const g = geometryOf(network, course, network.courses.indexOf(course));
  const points: CourseOutline['points'] = [];
  for (const { edge, forward } of g.legs) {
    const samples = edge.sample(stepM);
    if (!forward) samples.reverse();
    // Le premier point d'une route est le dernier de la précédente : une fois suffit.
    for (const { x, z } of points.length ? samples.slice(1) : samples) points.push({ x, z });
  }
  return { points, lengthM: g.lengthM, climbM: g.climbM, maxGradePct: g.maxGradePct };
}

/** Profil d'altitude d'une boucle : distance cumulée, altitude, et où chaque route commence. */
function profileOf(g: CourseGeometry, landmarks: readonly Landmark[] = []) {
  const pts: { d: number; alt: number }[] = [];
  const marks: { d: number; to: number; name: string }[] = [];
  /** Les lieux réels du parcours, au premier passage : distance, altitude, nom. */
  const sites: { d: number; alt: number; name: string }[] = [];
  const seen = new Set<Landmark>();
  let d0 = 0;
  for (const { edge: e, forward } of g.legs) {
    const samples = e.sample(20, true);
    if (!forward) samples.reverse();
    for (const p of samples) pts.push({ d: d0 + (forward ? p.s : e.lengthM - p.s), alt: p.altitude });
    marks.push({ d: d0, to: d0 + e.lengthM, name: e.name });
    for (const l of landmarks) {
      if (l.kind !== 'site' || l.edge !== e.id || seen.has(l) || !SITE_GLYPHS[l.model]) continue;
      seen.add(l);
      sites.push({ d: d0 + (forward ? l.s : e.lengthM - l.s), alt: e.altitudeAt(l.s), name: l.name });
    }
    d0 += e.lengthM;
  }
  return { pts, marks, sites };
}

/** Hauteur à ajouter aux altitudes d'un parcours pour afficher les vraies (une vraie montagne, posée plus bas). */
const datumOf = (g: CourseGeometry) => g.legs[0]!.edge.def.datumM ?? 0;

/**
 * Échelle d'altitude commune aux parcours : un parcours plat doit avoir l'air plat à côté d'une montagne. Une vraie
 * montagne (1 100 m de dénivelé, à ses vraies cotes) a la sienne : elle écraserait tous les autres.
 */
function altitudeRange(all: CourseGeometry[], of: CourseGeometry = all[0]!): { lo: number; hi: number } {
  const geoms = all.filter((g) => datumOf(g) === datumOf(of));
  const alts = geoms.flatMap((g) => profileOf(g).pts.map((p) => p.alt + datumOf(g)));
  const lo = Math.floor(Math.min(...alts) / 100) * 100;
  return { lo, hi: Math.max(Math.ceil(Math.max(...alts) / 100) * 100, lo + 100) };
}

/** Texte lisible sur n'importe quel fond : un liseré de la couleur du papier autour des lettres. */
function label(
  x: number,
  y: number,
  text: string,
  o: { size?: number; weight?: number; fill?: string; anchor?: 'start' | 'middle' | 'end'; italic?: boolean } = {},
) {
  const { size = 13, weight = 500, fill = COLORS.ink, anchor = 'start', italic = false } = o;
  return (
    `<text x="${n1(x)}" y="${n1(y)}" font-size="${n1(size)}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"` +
    `${italic ? ' font-style="italic"' : ''} stroke="${COLORS.paper}" stroke-width="${n1(size * 0.3)}" stroke-linejoin="round" paint-order="stroke">${esc(text)}</text>`
  );
}

const VELO = {
  casing: '#FFFFFF',
  band: '#4D9AD6',
  infield: '#7CC05A',
  stripe: '#8ACB66',
  brick: '#A5553B',
  roof: '#2B3A55',
  ink: '#14171A',
  white: '#FFFFFF',
};

/** Contour d'un stade (rectangle aux bouts en demi-cercle), centré, de demi-longueur `w` et demi-largeur `h`. */
const stadium = (w: number, h: number) =>
  `M${n1(-w + h)} ${n1(-h)} H${n1(w - h)} A${n1(h)} ${n1(h)} 0 0 1 ${n1(w - h)} ${n1(h)} H${n1(-w + h)} A${n1(h)} ${n1(h)} 0 0 1 ${n1(-w + h)} ${n1(-h)} Z`;

/**
 * Icône d'un vélodrome, centrée sur l'origine, la ligne droite d'arrivée en bas (au sud quand le site n'est pas tourné) :
 * piste à la couleur `track` sur un liseré blanc, bande bleue au pied, pelouse rayée et terrain, tribune de brique au toit
 * sombre le long de la ligne droite d'arrivée, damier de la ligne, et la porte des coureurs, ouverte dans la ligne droite
 * opposée. `k` règle la taille (1 : 64 unités de long).
 */
export function velodromeIcon(track: string, k = 1): string {
  const w = 32 * k;
  const h = 17 * k;
  const t = 6.5 * k; // largeur de la piste
  const out: string[] = [];
  // Tribune : un bâtiment de brique sous un toit sombre, dehors, le long de la ligne droite d'arrivée, avec son pavillon
  // d'entrée au milieu et ses fenêtres.
  const sw = w * 0.62;
  const sy = h + 1.5 * k;
  out.push(`<rect x="${n1(-sw - 1.6 * k)}" y="${n1(sy - 1.6 * k)}" width="${n1(2 * sw + 3.2 * k)}" height="${n1(10.2 * k)}" rx="${n1(2 * k)}" fill="${VELO.casing}"/>`);
  out.push(`<rect x="${n1(-sw)}" y="${n1(sy)}" width="${n1(2 * sw)}" height="${n1(7 * k)}" rx="${n1(1 * k)}" fill="${VELO.brick}"/>`);
  out.push(`<path d="M${n1(-sw)} ${n1(sy)} H${n1(sw)} L${n1(sw - 1.5 * k)} ${n1(sy + 3 * k)} H${n1(-sw + 1.5 * k)} Z" fill="${VELO.roof}"/>`);
  for (let i = -2; i <= 2; i++) if (i) out.push(`<rect x="${n1(i * sw * 0.38 - 1.2 * k)}" y="${n1(sy + 4.2 * k)}" width="${n1(2.4 * k)}" height="${n1(1.6 * k)}" fill="#9CCBE6"/>`);
  out.push(`<rect x="${n1(-3.2 * k)}" y="${n1(sy - 0.5 * k)}" width="${n1(6.4 * k)}" height="${n1(8.6 * k)}" rx="${n1(0.8 * k)}" fill="${VELO.brick}" stroke="${VELO.casing}" stroke-width="${n1(0.6 * k)}"/>`); // pavillon d'entrée
  // Piste sur son liseré blanc : le haut du virage plus sombre (le dévers), une ligne peinte, la bande bleue, la pelouse.
  out.push(`<path d="${stadium(w + 3 * k, h + 3 * k)}" fill="${VELO.casing}"/>`);
  out.push(`<path d="${stadium(w, h)}" fill="${track}"/>`);
  out.push(`<path d="${stadium(w - 0.9 * k, h - 0.9 * k)}" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="${n1(1.8 * k)}"/>`);
  out.push(`<path d="${stadium(w - t * 0.6, h - t * 0.6)}" fill="none" stroke="${VELO.white}" stroke-opacity=".8" stroke-width="${n1(0.6 * k)}"/>`);
  out.push(`<path d="${stadium(w - t, h - t)}" fill="${VELO.band}"/>`);
  const iw = w - t - 1.4 * k;
  const ih = h - t - 1.4 * k;
  out.push(`<path d="${stadium(iw, ih)}" fill="${VELO.infield}"/>`);
  // Bandes de tonte et terrain de rugby.
  const px = iw - ih * 0.55;
  for (let i = 0; i < 6; i += 2) out.push(`<rect x="${n1(-px + (2 * px * i) / 6)}" y="${n1(-ih * 0.62)}" width="${n1((2 * px) / 6)}" height="${n1(ih * 1.24)}" fill="${VELO.stripe}"/>`);
  out.push(`<rect x="${n1(-px)}" y="${n1(-ih * 0.62)}" width="${n1(2 * px)}" height="${n1(ih * 1.24)}" fill="none" stroke="${VELO.white}" stroke-width="${n1(0.7 * k)}"/>`);
  out.push(`<line x1="0" y1="${n1(-ih * 0.62)}" x2="0" y2="${n1(ih * 0.62)}" stroke="${VELO.white}" stroke-width="${n1(0.7 * k)}"/>`);
  // Damier de la ligne d'arrivée, en travers de la ligne droite du bas.
  const cx = 4 * k;
  const sq = t / 3;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 2; c++) out.push(`<rect x="${n1(cx + c * sq * 0.8)}" y="${n1(h - t + r * sq)}" width="${n1(sq * 0.8)}" height="${n1(sq)}" fill="${(r + c) % 2 ? VELO.ink : VELO.white}"/>`);
  }
  // Porte des coureurs : une ouverture dans le liseré de la ligne droite du haut, entre deux piliers.
  const gx = 4.5 * k;
  out.push(`<rect x="${n1(gx - 2.4 * k)}" y="${n1(-h - 3.2 * k)}" width="${n1(4.8 * k)}" height="${n1(3.4 * k)}" fill="${track}"/>`);
  for (const sx of [-1, 1]) out.push(`<rect x="${n1(gx + sx * 2.6 * k - 0.9 * k)}" y="${n1(-h - 4 * k)}" width="${n1(1.8 * k)}" height="${n1(2.6 * k)}" rx="${n1(0.4 * k)}" fill="${VELO.brick}"/>`);
  return out.join('');
}

/**
 * Icône d'un ascenseur, centrée sur l'origine : une pastille sombre cerclée de jaune pâle, une flèche vers le haut.
 * `k` règle la taille (1 : 22 unités de diamètre).
 */
export function liftIcon(k = 1): string {
  const r = 11 * k;
  return (
    `<circle r="${n1(r + 2.5 * k)}" fill="#fff"/><circle r="${n1(r)}" fill="#1B1840" stroke="#F5D547" stroke-width="${n1(2.5 * k)}"/>` +
    `<path d="M0 ${n1(-6 * k)} L${n1(5 * k)} ${n1(0)} M0 ${n1(-6 * k)} L${n1(-5 * k)} 0 M0 ${n1(-6 * k)} V${n1(6 * k)}" stroke="#FFF6C8" stroke-width="${n1(2.2 * k)}" stroke-linecap="round" fill="none"/>`
  );
}

type Box = { minX: number; maxX: number; minZ: number; maxZ: number };

/**
 * Ce que montre la carte : tout le réseau, ou, pour un parcours, le pays inventé et les routes de ce parcours. Les
 * vraies routes (l'Alpe à l'ouest, Mont-Tremblant à l'est) s'étendent sur des dizaines de kilomètres : la carte d'un
 * parcours des Érables ne les montre pas en entier, celle de Mont-Tremblant ne montre pas l'Alpe.
 */
function frameOf(network: RoadNetwork, course?: CourseDef, survey?: boolean): Box {
  if (!course) return network.bounds();
  const real = new Set((network.def.regions ?? []).flatMap((r) => r.edges));
  const own = new Set(network.courseLegs(course).map((l) => l.edge));
  const b = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const e of network.edges.values()) {
    if (real.has(e.id) && !own.has(e)) continue;
    for (const p of e.sample(50, survey)) {
      b.minX = Math.min(b.minX, p.x);
      b.maxX = Math.max(b.maxX, p.x);
      b.minZ = Math.min(b.minZ, p.z);
      b.maxZ = Math.max(b.maxZ, p.z);
    }
  }
  return b;
}

/** Vrai si la route a au moins un point dans la boîte `b` élargie de `margin`. */
function inFrame(e: Edge, b: Box, margin: number, survey?: boolean): boolean {
  return e.sample(100, survey).some((p) => p.x >= b.minX - margin && p.x <= b.maxX + margin && p.z >= b.minZ - margin && p.z <= b.maxZ + margin);
}

/** Points de la route échantillonnés tous les `stepM`, convertis par `to`. */
function polyline(edge: Edge, to: (x: number, z: number) => Pt, stepM: number, survey?: boolean): string {
  return edge
    .sample(stepM, survey)
    .map((p, i) => {
      const q = to(p.x, p.z);
      return `${i ? 'L' : 'M'}${n1(q.x)} ${n1(q.y)}`;
    })
    .join(' ');
}

/** Un profil d'altitude dans le cadre [x, x+w] × [y, y+h] : zone colorée, repères d'altitude, nom des routes dessous. */
function profileChart(g: CourseGeometry, range: { lo: number; hi: number }, x: number, y: number, w: number, h: number, fs: number, landmarks: readonly Landmark[] = []): string {
  const { pts, marks, sites } = profileOf(g, landmarks);
  const { lo, hi } = range;
  // La place des cotes : quatre chiffres à la montagne.
  const left = (hi >= 1000 ? 48 : 38) * fs;
  const px = (d: number) => x + left + (d / g.lengthM) * (w - left);
  const py = (a: number) => y + h - ((a - lo) / (hi - lo)) * h;
  const datum = datumOf(g);
  const out: string[] = [];
  for (const a of [lo, hi]) {
    out.push(`<line x1="${n1(x + left)}" y1="${n1(py(a))}" x2="${n1(x + w)}" y2="${n1(py(a))}" stroke="${COLORS.grid}"/>`);
    out.push(`<text x="${n1(x + left - 6 * fs)}" y="${n1(py(a) + 4 * fs)}" font-size="${n1(12 * fs)}" fill="${COLORS.muted}" text-anchor="end">${a} m</text>`);
  }
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${n1(px(p.d))} ${n1(py(p.alt + datum))}`).join(' ');
  out.push(`<path d="${line} L${n1(px(g.lengthM))} ${n1(py(lo))} L${n1(px(0))} ${n1(py(lo))} Z" fill="${g.fill}"/>`);
  out.push(`<path d="${line}" fill="none" stroke="${g.color}" stroke-width="${n1(3 * fs)}" stroke-linejoin="round"/>`);
  // Les lieux réels : un point sur le profil, à leur passage ; leur nom au survol.
  for (const s of sites) {
    out.push(
      `<g class="profile-site"><title>${esc(s.name)}</title><circle cx="${n1(px(s.d))}" cy="${n1(py(s.alt + datum))}" r="${n1(3.5 * fs)}" fill="${COLORS.ink}" stroke="#fff" stroke-width="${n1(1.2 * fs)}"/></g>`,
    );
  }
  marks.forEach((m, i) => {
    if (i > 0) out.push(`<line x1="${n1(px(m.d))}" y1="${n1(py(lo))}" x2="${n1(px(m.d))}" y2="${n1(py(lo) + 7 * fs)}" stroke="${COLORS.muted}"/>`);
    const wPx = px(m.to) - px(m.d);
    // Trop court pour son nom (la Jetée, l'ascenseur) : le nom chevaucherait ses voisins.
    if (wPx < m.name.length * 5.5 * fs) return;
    out.push(
      `<text x="${n1((px(m.d) + px(m.to)) / 2)}" y="${n1(py(lo) + 22 * fs)}" font-size="${n1((wPx < 80 * fs ? 11 : 12) * fs)}" fill="${COLORS.ink}" text-anchor="middle">${esc(m.name)}</text>`,
    );
  });
  return out.join('\n');
}

/**
 * Profil d'altitude d'un parcours seul, à l'échelle commune du réseau : pour l'écran de choix. Un cadre `width` de large,
 * avec le nom, la longueur, la montée et la pente maximale au-dessus.
 */
/** `plotHeight` : hauteur du tracé seul, sans la ligne du haut ni les noms des montées, en unités du SVG. */
export function renderCourseProfile(all: RoadNetwork, courseId: string, width = 460, fontScale = 1, plotHeight = 150): NetworkMap {
  const network = all.worldOf(courseId);
  const geoms = network.courses.map((c, i) => geometryOf(network, c, i));
  const g = geoms.find((x) => x.course.id === courseId) ?? geoms[0]!;
  const range = altitudeRange(geoms, g);
  const PH = plotHeight;
  const height = Math.round(58 + PH + 36 * fontScale);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="${esc(FONT)}">` +
    `<text x="0" y="16" font-size="${n1(14 * fontScale)}" fill="${COLORS.muted}">${esc(
      tr('{km} km · +{climb} m de montée · pente max {grade} %', { km: fr(g.lengthM / 1000), climb: fr(Math.round(g.climbM / 10) * 10, 0), grade: fr(g.maxGradePct) }),
    )}</text>` +
    profileChart(g, range, 0, 32, width, PH, fontScale, network.landmarks) +
    '</svg>';
  return { svg, width, height };
}

/**
 * Profil d'altitude réduit à son tracé, sans aucun texte, à l'échelle commune du réseau : pour les touches du choix de
 * parcours, où l'on compare d'un coup d'œil une montagne et un plat.
 */
export function renderCourseSparkline(net: RoadNetwork, courseId: string, width = 150, height = 52): NetworkMap {
  const network = net.worldOf(courseId);
  const geoms = network.courses.map((c, i) => geometryOf(network, c, i));
  const g = geoms.find((x) => x.course.id === courseId) ?? geoms[0]!;
  const { lo, hi } = altitudeRange(geoms, g);
  const datum = datumOf(g);
  // Une vignette n'a pas besoin d'un point tous les 20 m : environ 80 points, en gardant toujours le dernier.
  const all = profileOf(g).pts;
  const every = Math.max(1, Math.floor(all.length / 80));
  const pts = all.filter((_, i) => i % every === 0 || i === all.length - 1);
  const px = (d: number) => (d / g.lengthM) * width;
  const py = (a: number) => height - 2 - ((a - lo) / (hi - lo)) * (height - 4);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${n1(px(p.d))} ${n1(py(p.alt + datum))}`).join(' ');
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">` +
    `<path d="${line} L${n1(width)} ${n1(py(lo))} L0 ${n1(py(lo))} Z" fill="${g.fill}"/>` +
    `<path d="${line}" fill="none" stroke="${g.color}" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
  return { svg, width, height };
}

export function renderNetworkMap(all: RoadNetwork, opts: MapOptions = {}): NetworkMap {
  const { layout = 'sheet', selected, labels = 'all', fontScale = 1, stepM = 20, pxPerUnit, minTextPx, legend = true } = opts;
  // Un monde à la fois : celui du parcours retenu, sinon le premier.
  const network = all.worldOf(selected);
  const fs = fontScale;
  /** Taille d'un texte : grossie par `fontScale`, et jamais plus petite que `minTextPx` une fois le dessin affiché. */
  const T = (px: number) => Math.max(px * fs, pxPerUnit && minTextPx ? minTextPx / pxPerUnit : 0);
  const thin = labels === 'none';
  /** Traits et pastilles épaissis pour une miniature, où la carte est vue très petite. */
  const lw = thin ? 2.4 : 1;
  const sheet = layout === 'sheet';

  // La marge autour des routes grandit avec les textes : sur la carte basse d'un téléphone, les noms des lieux du bord y tiennent.
  const PAD = labels === 'none' ? 70 : Math.round(70 * Math.max(1, fs / 1.6));
  const b = frameOf(network, network.courses.find((c) => c.id === selected), thin);
  const spanX = b.maxX - b.minX;
  const spanZ = b.maxZ - b.minZ;
  const scale = (1500 - 2 * PAD) / spanZ;
  // Au moins 820 de large ; un monde plus large que haut (l'Alpe à l'ouest des Érables) élargit la carte.
  const MAP_W = Math.max(820, Math.round(spanX * scale + 2 * PAD));
  // La planche s'allonge si la colonne de droite (légende et un profil par parcours) dépasse la carte.
  const column = 128 + 26 * (network.courses.length + 2) + 140 + (network.velodromes.length ? 36 : 0) + network.courses.length * 268 + 30;
  const H = Math.max(Math.round(spanZ * scale + 2 * PAD), sheet ? column : 0);
  const W = sheet ? MAP_W + 580 : MAP_W;
  const ox = PAD + (MAP_W - 2 * PAD - spanX * scale) / 2;
  const to = (x: number, z: number): Pt => ({ x: ox + (x - b.minX) * scale, y: PAD + (z - b.minZ) * scale });

  const courses = network.courses.map((c, i) => geometryOf(network, c, i));
  const chosen = courses.find((g) => g.course.id === selected);
  const inCourse = new Map<string, CourseGeometry[]>();
  for (const g of courses) for (const e of g.edges) inCourse.set(e.id, [...(inCourse.get(e.id) ?? []), g]);

  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${esc(FONT)}">`);
  out.push(`<title>${esc(network.name)} : carte des parcours</title>`);
  if (sheet) out.push(`<rect width="${W}" height="${H}" fill="${COLORS.paper}"/>`);

  /* ---------- Quadrillage de 1 km ---------- */
  if (!thin) {
    const kmX0 = Math.ceil(b.minX / 1000) * 1000;
    const kmZ0 = Math.ceil(b.minZ / 1000) * 1000;
    out.push(`<g stroke="${COLORS.grid}" stroke-width="1">`);
    for (let x = kmX0; x <= b.maxX; x += 1000) {
      const a = to(x, b.minZ - 250);
      const c = to(x, b.maxZ + 250);
      out.push(`<line x1="${n1(a.x)}" y1="${n1(a.y)}" x2="${n1(c.x)}" y2="${n1(c.y)}"/>`);
    }
    for (let z = kmZ0; z <= b.maxZ; z += 1000) {
      const a = to(b.minX - 250, z);
      const c = to(b.maxX + 250, z);
      out.push(`<line x1="${n1(a.x)}" y1="${n1(a.y)}" x2="${n1(c.x)}" y2="${n1(c.y)}"/>`);
    }
    out.push('</g>');
  }

  /* ---------- Lacs et canal ---------- */
  // Hors du cadre (les lacs autour d'une vraie route d'un autre parcours), rien n'est dessiné, comme pour les routes.
  const margin = PAD / scale;
  for (const w of network.water) {
    // Un bout de rivière, découpé autour d'un pont, ferait sur le plan une tache coupée net : on ne le dessine pas.
    if (w.kind === 'river') continue;
    const xs = w.shore.map((p) => p[0]);
    const zs = w.shore.map((p) => p[1]);
    if (Math.max(...xs) < b.minX - margin || Math.min(...xs) > b.maxX + margin || Math.max(...zs) < b.minZ - margin || Math.min(...zs) > b.maxZ + margin) continue;
    const d = w.shore.map((p, i) => `${i ? 'L' : 'M'}${n1(to(p[0], p[1]).x)} ${n1(to(p[0], p[1]).y)}`).join(' ');
    out.push(`<path d="${d} Z" fill="${COLORS.water}" stroke="${COLORS.shore}" stroke-width="${n1(1.5 * lw)}" stroke-linejoin="round"/>`);
  }

  /* ---------- Routes hors parcours, puis parcours ---------- */
  // La piste d'un vélodrome est dessinée par son icône, et ses deux nœuds (porte, ligne d'arrivée) n'en sont pas. Un
  // ascenseur n'a pas de tracé en plan : il est dessiné par son icône, à son pied.
  // Hors du cadre (une vraie route d'un autre parcours), rien n'est dessiné : la carte reste légère.
  const shown = [...network.edges.values()].filter((e) => inFrame(e, b, PAD / scale, thin));
  const edges = shown.filter((e) => e.def.surface !== 'track' && e.def.surface !== 'athletics' && !e.isLift);
  const lifts = shown.filter((e) => e.isLift);
  const shownIds = new Set(shown.map((e) => e.id));
  const cables = lifts.filter((e) => e.def.lift!.cable);
  const inVelodrome = (x: number, z: number) => network.velodromes.some((v) => v.covers(x, z));
  out.push(`<g fill="none" stroke-linecap="round" stroke-linejoin="round">`);
  for (const e of edges.filter((e) => !inCourse.has(e.id))) {
    const d = polyline(e, to, stepM, thin);
    out.push(`<path d="${d}" stroke="${COLORS.roadCasing}" stroke-width="${n1(10 * lw)}"/><path d="${d}" stroke="${COLORS.road}" stroke-width="${n1(5 * lw)}"/>`);
  }
  for (const e of edges.filter((e) => inCourse.has(e.id))) {
    const d = polyline(e, to, stepM, thin);
    const owners = inCourse.get(e.id)!;
    if (chosen && !owners.includes(chosen)) {
      // Le parcours choisi n'y passe pas : on la voit, mais en retrait.
      out.push(`<g opacity=".3"><path d="${d}" stroke="${COLORS.roadCasing}" stroke-width="${n1(15 * lw)}"/><path d="${d}" stroke="${owners[0]!.color}" stroke-width="${n1(8 * lw)}"/></g>`);
      continue;
    }
    out.push(`<path d="${d}" stroke="${COLORS.roadCasing}" stroke-width="${n1(15 * lw)}"/>`);
    out.push(`<path d="${d}" stroke="${(chosen ?? owners[0]!).color}" stroke-width="${n1(8 * lw)}"/>`);
    // Une route commune à plusieurs parcours, sans choix : les couleurs en tirets alternés.
    if (!chosen) owners.slice(1).forEach((g) => out.push(`<path d="${d}" stroke="${g.color}" stroke-width="${n1(8 * lw)}" stroke-dasharray="11 11"/>`));
  }
  // Routes du ciel : un filet de lumière au milieu, pour les distinguer des routes au sol qu'elles survolent.
  for (const e of edges.filter((e) => e.def.surface === 'sky')) {
    const dim = chosen && !(inCourse.get(e.id) ?? []).includes(chosen);
    out.push(`<path d="${polyline(e, to, stepM, thin)}" stroke="#FFF6C8" stroke-width="${n1(2 * lw)}" stroke-dasharray="${n1(2 * lw)} ${n1(7 * lw)}"${dim ? ' opacity=".3"' : ''}/>`);
  }
  out.push('</g>');

  // Les textes évitent le tracé et les uns les autres (`LabelPlacer`) : un point tous les 4 px le long de chaque route.
  const routePts = edges.flatMap((e) => e.sample(Math.max(1, 4 / scale), thin).map((p) => to(p.x, p.z)));
  // Le câble d'un téléphérique, tiré droit d'une gare à l'autre.
  for (const e of cables) {
    const a = to(e.from.x, e.from.z);
    const c = to(e.to.x, e.to.z);
    const n = Math.ceil(Math.hypot(c.x - a.x, c.y - a.y) / 4);
    for (let i = 0; i <= n; i++) routePts.push({ x: a.x + ((c.x - a.x) * i) / n, y: a.y + ((c.y - a.y) * i) / n });
  }
  const placer = new LabelPlacer(routePts, { x0: 8, y0: 8, x1: MAP_W - 8, y1: H - 8 }, 8 * lw);

  /** Repères kilométriques dont le chiffre reste à placer : point, cap de la route, côté préféré. */
  const kmMarks: { q: Pt; h: number; side: number; text: string; color: string }[] = [];

  /* ---------- Flèches de sens de marche et repères kilométriques ---------- */
  if (!thin) {
    const arrow = (p: Pt, heading: number, color: string) =>
      `<path d="M-6 -5 L6 0 L-6 5 Z" fill="${color}" stroke="#fff" stroke-width="1.5" stroke-linejoin="round" transform="translate(${n1(p.x)} ${n1(p.y)}) rotate(${n1((heading * 180) / Math.PI)}) scale(${n1(fs)})"/>`;
    const seenArrows = new Set<string>();
    (chosen ? [chosen] : courses).forEach((g, ci) => {
      let d0 = 0;
      let nextKm = 2000;
      const drawn = new Set<Edge>();
      for (const { edge: e, forward } of g.legs) {
        if (!forward || drawn.has(e)) {
          // Un retour repasse sur l'aller (après un demi-tour) : ni flèches ni kilomètres de plus.
          d0 += e.lengthM;
          while (nextKm <= d0) nextKm += 2000;
          continue;
        }
        drawn.add(e);
        if (e.def.surface === 'athletics') continue; // au cœur de l'icône du vélodrome
        for (let s = 450; s < e.lengthM - 150; s += 700) {
          const key = `${e.id}:${Math.round(s / 700)}`;
          if (seenArrows.has(key)) continue;
          seenArrows.add(key);
          const p = e.pointAt(s);
          out.push(arrow(to(p.x, p.z), e.headingAt(s), '#14171A'));
        }
        // Repère tous les 2 km, d'un côté puis de l'autre selon le parcours : pas de chevauchement.
        while (nextKm <= d0 + e.lengthM) {
          const p = e.pointAt(nextKm - d0);
          const h = e.headingAt(nextKm - d0);
          const side = ci % 2 === 0 ? 1 : -1;
          const q = to(p.x, p.z);
          out.push(`<circle cx="${n1(q.x)}" cy="${n1(q.y)}" r="${n1(3 * fs)}" fill="#fff" stroke="${g.color}" stroke-width="${n1(2 * fs)}"/>`);
          // Son chiffre est placé après les noms (`kmMarks`), là où il ne gêne rien.
          kmMarks.push({ q, h, side, text: `${nextKm / 1000}`, color: g.color });
          nextKm += 2000;
        }
        d0 += e.lengthM;
      }
    });

    /* ---------- Repères : arches, Marie ---------- */
    for (const l of network.landmarks) {
      const e = network.edges.get(l.edge)!;
      if (l.kind === 'arch') {
        if (labels !== 'all') continue; // empilées autour des carrefours, elles font des taches sur une carte réduite
        const p = e.pointAt(l.s);
        const h = e.headingAt(l.s);
        const q = to(p.x, p.z);
        const dx = Math.sin(h) * 11 * fs;
        const dy = -Math.cos(h) * 11 * fs;
        out.push(`<line x1="${n1(q.x - dx)}" y1="${n1(q.y - dy)}" x2="${n1(q.x + dx)}" y2="${n1(q.y + dy)}" stroke="${COLORS.ink}" stroke-width="${n1(4 * fs)}" stroke-linecap="round"/>`);
      } else if (l.kind === 'marie') {
        const q = to(e.pointAt(l.s).x, e.pointAt(l.s).z);
        out.push(`<circle cx="${n1(q.x)}" cy="${n1(q.y)}" r="${n1(9 * fs)}" fill="#D9483B" stroke="#fff" stroke-width="2"/>`);
        out.push(`<text x="${n1(q.x)}" y="${n1(q.y + 4 * fs)}" font-size="${n1(T(11))}" font-weight="800" fill="#fff" text-anchor="middle">M</text>`);
      } else if (l.kind === 'site') {
        // Un lieu réel : un rond sombre à son pictogramme, à sa vraie place ; son nom au survol. Les panneaux d'entrée
        // de commune n'y sont pas : le nom des carrefours suffit.
        const glyph = SITE_GLYPHS[l.model];
        if (!glyph || !shownIds.has(l.edge)) continue;
        const q = to(l.x, l.z);
        const r = 7 * fs;
        out.push(
          `<g class="map-site"><title>${esc(l.name)}</title><circle cx="${n1(q.x)}" cy="${n1(q.y)}" r="${n1(r)}" fill="${COLORS.ink}" stroke="#fff" stroke-width="${n1(1.5 * fs)}"/>` +
            `<text x="${n1(q.x)}" y="${n1(q.y + 3.6 * fs)}" font-size="${n1(10 * fs)}" font-weight="800" fill="#fff" text-anchor="middle">${glyph}</text></g>`,
        );
        placer.block({ x0: q.x - r, y0: q.y - r, x1: q.x + r, y1: q.y + r });
      } else if (l.kind === 'stretch' && l.character === 'highway' && shownIds.has(l.edge)) {
        // Une voie rapide : un filet blanc au milieu du tracé, comme une autoroute sur une carte routière.
        const pts: string[] = [];
        for (let s = l.from; s <= l.to; s += stepM * 2) {
          const q = to(e.pointAt(s).x, e.pointAt(s).z);
          pts.push(`${pts.length ? 'L' : 'M'}${n1(q.x)} ${n1(q.y)}`);
        }
        out.push(`<path d="${pts.join(' ')}" fill="none" stroke="#fff" stroke-width="${n1(1.6 * lw)}" stroke-linecap="round"/>`);
      } else if (l.kind === 'richard') {
        const q = to(e.pointAt(l.s).x, e.pointAt(l.s).z);
        out.push(`<circle cx="${n1(q.x)}" cy="${n1(q.y)}" r="${n1(9 * fs)}" fill="#F08A24" stroke="#fff" stroke-width="2"/>`);
        out.push(`<text x="${n1(q.x)}" y="${n1(q.y + 4 * fs)}" font-size="${n1(T(11))}" font-weight="800" fill="#fff" text-anchor="middle">R</text>`);
      }
    }
  }

  /* ---------- Places des noms : les carrefours d'abord, puis les routes ---------- */
  // Le triangle du sommet marque le point le plus haut au sol (le Sommet du col), pas celui de la route du ciel.
  const ground = edges.filter((e) => e.def.surface !== 'sky' && !e.def.datumM);
  const summit = (ground.length ? ground : edges).reduce((m, e) => (e.to.altitude > m.to.altitude ? e : m)).to;
  const liftNodes = new Set(lifts.filter((e) => !e.def.lift!.cable).flatMap((e) => [e.from.id, e.to.id]));
  const framed = (x: number, z: number) => x >= b.minX - PAD / scale && x <= b.maxX + PAD / scale && z >= b.minZ - PAD / scale && z <= b.maxZ + PAD / scale;
  const junctions = [...network.nodes.values()].filter((n) => !inVelodrome(n.x, n.z) && !liftNodes.has(n.id) && framed(n.x, n.z));
  const dotRadius = (n: NodeDef) => (network.incident(n.id).length >= 3 ? 11 : 8) * (thin ? 2 : fs > 1 ? 1.4 : 1);
  for (const n of junctions) {
    const q = to(n.x, n.z);
    const r = dotRadius(n) + 2;
    placer.block({ x0: q.x - r, y0: q.y - r, x1: q.x + r, y1: q.y + r });
  }
  // Les icônes et leurs textes, à place fixe (dessinés plus bas) : un vélodrome, le pied d'un ascenseur.
  for (const v of network.velodromes) {
    const q = to(v.def.x, v.def.z);
    const k = thin ? 1.7 : fs > 1 ? 1.25 * fs : 1;
    const w = Math.max(36 * k, textWidth(tr('piste de 500 m · {altitude} m', { altitude: Math.round(v.def.altitude) }), T(13), 0.56) / 2);
    placer.block({ x0: q.x - w, y0: q.y - 22 * k, x1: q.x + w, y1: q.y + 30 * k + 34 * fs });
  }
  for (const e of lifts.filter((e) => !e.def.lift!.cable)) {
    const q = to(e.from.x, e.from.z);
    const k = thin ? 1.8 : fs > 1 ? 1.25 * fs : 1;
    placer.block({ x0: q.x - 14 * k, y0: q.y - 14 * k, x1: q.x + 14 * k, y1: q.y + 14 * k });
    if (labels !== 'none') {
      const right = e.from.x < (b.minX + b.maxX) / 2;
      const w = textWidth(`${Math.round(e.from.altitude)} → ${Math.round(e.to.altitude)} m · ${e.to.name}`, T(13), 0.56);
      const x0 = right ? q.x + 20 * k : q.x - 20 * k - w;
      placer.block({ x0, y0: q.y - 16 * fs, x1: x0 + w, y1: q.y + 19 * fs });
    }
  }
  type Anchor = 'start' | 'middle' | 'end';
  /** Où écrire le nom et l'altitude de chaque carrefour : le milieu des deux lignes, et leur alignement. */
  const nodeLabels = new Map<string, { x: number; y: number; anchor: Anchor }>();
  if (labels !== 'none') {
    for (const node of junctions) {
      const q = to(node.x, node.z);
      const side = node.x < (b.minX + b.maxX) / 2 ? 1 : -1;
      const w = Math.max(textWidth(node.name, T(16), 0.6), textWidth(`${Math.round(node.altitude + (node.datumM ?? 0))} m`, T(13), 0.56));
      const spot = (dx: number, dy: number, anchor: Anchor): LabelSpot<{ x: number; y: number; anchor: Anchor }> => {
        const x = q.x + dx * fs;
        const y = q.y + dy * fs;
        const x0 = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
        return { box: { x0, y0: y - 16 * fs, x1: x0 + w, y1: y + 19 * fs }, at: { x, y, anchor } };
      };
      const toward = (k: number): Anchor => (k > 0 ? 'start' : 'end');
      // Par ordre de préférence : du côté opposé au centre de la carte, de l'autre côté, en biais, au-dessus, au-dessous.
      const spots = [
        spot(18 * side, 0, toward(side)),
        spot(-18 * side, 0, toward(-side)),
        spot(14 * side, -30, toward(side)),
        spot(14 * side, 32, toward(side)),
        spot(-14 * side, -30, toward(-side)),
        spot(-14 * side, 32, toward(-side)),
        spot(0, -40, 'middle'),
        spot(0, 42, 'middle'),
      ];
      // Le pied d'une vraie montagne touche presque le carrefour d'où l'on vient : son nom passe d'abord au-dessus.
      if (node.datumM && node.altitude === 0) spots.unshift(spot(18 * side, -34, toward(side)));
      nodeLabels.set(node.id, placer.place(spots).at);
    }
  }
  if (labels === 'all') {
    for (const e of edges) {
      const w = textWidth(e.name, T(13), 0.57);
      const spots: LabelSpot<{ x: number; y: number; anchor: Anchor }>[] = [];
      for (const f of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
        const p = e.pointAt(e.lengthM * f);
        const h = e.headingAt(e.lengthM * f);
        const q = to(p.x, p.z);
        // D'abord de l'autre côté des repères kilométriques : à droite de la route dans son sens.
        for (const k of [1, -1]) {
          const x = q.x - Math.sin(h) * 26 * fs * k;
          const y = q.y + Math.cos(h) * 26 * fs * k;
          const anchor: Anchor = -Math.sin(h) * k >= 0 ? 'start' : 'end';
          const x0 = anchor === 'start' ? x : x - w;
          spots.push({ box: { x0, y0: y - 8 * fs, x1: x0 + w, y1: y + 7 * fs }, at: { x, y, anchor } });
        }
      }
      const { at } = placer.place(spots);
      out.push(label(at.x, at.y + 4 * fs, e.name, { size: T(13), weight: 600, fill: COLORS.muted, anchor: at.anchor, italic: true }));
    }
  }
  // Les chiffres des repères kilométriques : d'un côté de la route, ou de l'autre s'il tombe là sur un tracé ou un nom.
  for (const m of kmMarks) {
    const half = textWidth(m.text, T(12), 0.62) / 2;
    const { at } = placer.place(
      [m.side, -m.side].flatMap((k) =>
        [20, 30].map((dist) => {
          const x = m.q.x + Math.sin(m.h) * dist * fs * k;
          const y = m.q.y - Math.cos(m.h) * dist * fs * k;
          return { box: { x0: x - half, y0: y - 6 * fs, x1: x + half, y1: y + 6 * fs }, at: { x, y } };
        }),
      ),
    );
    out.push(label(at.x, at.y + 4 * fs, m.text, { size: T(12), weight: 700, fill: m.color, anchor: 'middle' }));
  }

  /* ---------- Vélodromes ---------- */
  for (const v of network.velodromes) {
    const q = to(v.def.x, v.def.z);
    const k = thin ? 1.7 : fs > 1 ? 1.25 * fs : 1;
    // Couleur de la piste : celle du parcours qui y tourne ; en retrait si un autre parcours est mis en avant.
    const owners = [...network.edges.values()].filter((e) => e.def.surface === 'track').flatMap((e) => inCourse.get(e.id) ?? []);
    const color = chosen && owners.includes(chosen) ? chosen.color : (owners[0]?.color ?? COLORS.road);
    const dim = chosen !== undefined && !owners.includes(chosen);
    out.push(`<g transform="translate(${n1(q.x)} ${n1(q.y)}) rotate(${n1((-v.def.yaw * 180) / Math.PI)})"${dim ? ' opacity=".55"' : ''}>${velodromeIcon(color, k)}</g>`);
    if (labels !== 'none') {
      const y = q.y + 30 * k + 14 * fs;
      out.push(label(q.x, y, v.def.name, { size: T(16), weight: 800, anchor: 'middle' }));
      out.push(label(q.x, y + 16 * fs, tr('piste de 500 m · {altitude} m', { altitude: Math.round(v.def.altitude) }), { size: T(13), weight: 500, fill: COLORS.muted, anchor: 'middle' }));
    }
  }

  /* ---------- Ascenseurs ---------- */
  for (const e of cables) {
    const a = to(e.from.x, e.from.z);
    const c = to(e.to.x, e.to.z);
    const dim = chosen !== undefined && !(inCourse.get(chosen.legs[0]!.edge.id) ?? []).includes(chosen);
    const d = `M${n1(a.x)} ${n1(a.y)} L${n1(c.x)} ${n1(c.y)}`;
    out.push(`<g fill="none"${dim ? ' opacity=".55"' : ''}><path d="${d}" stroke="#fff" stroke-width="${n1(6 * lw)}"/><path d="${d}" stroke="${COLORS.ink}" stroke-width="${n1(2.5 * lw)}" stroke-dasharray="${n1(9 * lw)} ${n1(6 * lw)}"/></g>`);
    if (labels === 'all') out.push(label((a.x + c.x) / 2, (a.y + c.y) / 2 + 22 * fs, e.name, { size: T(13), weight: 600, fill: COLORS.muted, anchor: 'middle', italic: true }));
  }
  for (const e of lifts.filter((e) => !e.def.lift!.cable)) {
    const q = to(e.from.x, e.from.z);
    const k = thin ? 1.8 : fs > 1 ? 1.25 * fs : 1;
    const dim = chosen !== undefined && !(inCourse.get(e.id) ?? []).includes(chosen);
    out.push(`<g transform="translate(${n1(q.x)} ${n1(q.y)})"${dim ? ' opacity=".55"' : ''}>${liftIcon(k)}</g>`);
    if (labels !== 'none') {
      const right = e.from.x < (b.minX + b.maxX) / 2;
      const lx = q.x + (right ? 20 : -20) * k;
      const anchor = right ? 'start' : 'end';
      out.push(label(lx, q.y - 2 * fs, e.name, { size: T(16), weight: 800, anchor }));
      out.push(label(lx, q.y + 15 * fs, `${Math.round(e.from.altitude)} → ${Math.round(e.to.altitude)} m · ${e.to.name}`, { size: T(13), weight: 500, fill: COLORS.muted, anchor }));
    }
  }

  /* ---------- Carrefours ---------- */
  for (const node of junctions) {
    const q = to(node.x, node.z);
    if (node.id === summit.id) {
      const r = 12 * (thin ? 2 : fs > 1 ? 1.4 : 1);
      out.push(`<path d="M${n1(q.x)} ${n1(q.y - r * 1.1)} L${n1(q.x + r)} ${n1(q.y + r * 0.75)} L${n1(q.x - r)} ${n1(q.y + r * 0.75)} Z" fill="${COLORS.ink}" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/>`);
    } else {
      const r = dotRadius(node);
      out.push(`<circle cx="${n1(q.x)}" cy="${n1(q.y)}" r="${n1(r)}" fill="#fff" stroke="${COLORS.ink}" stroke-width="${n1(3.5 * (thin ? 2 : 1))}"/>`);
    }
    const at = nodeLabels.get(node.id);
    if (at) {
      out.push(label(at.x, at.y - 2 * fs, node.name, { size: T(16), weight: 800, anchor: at.anchor }));
      out.push(label(at.x, at.y + 15 * fs, `${Math.round(node.altitude + (node.datumM ?? 0))} m`, { size: T(13), weight: 500, fill: COLORS.muted, anchor: at.anchor }));
    }
  }

  /* ---------- Échelle, nord et, hors planche, légende ---------- */
  if (!thin) {
    out.push(`<g transform="translate(${n1(PAD - 20)} ${n1(H - 34 * fs)})"><rect width="${n1(1000 * scale)}" height="${n1(6 * fs)}" fill="${COLORS.ink}"/><text y="${n1(-6 * fs)}" font-size="${n1(T(12))}" font-weight="700" fill="${COLORS.ink}">1 km</text></g>`);
    out.push(`<g transform="translate(${MAP_W - 44} ${n1(H - 66 * fs)}) scale(${n1(fs)})"><path d="M0 -26 L9 6 L0 0 L-9 6 Z" fill="${COLORS.ink}"/><text y="26" font-size="15" font-weight="800" fill="${COLORS.ink}" text-anchor="middle">N</text></g>`);
  }
  if (!sheet && !thin && legend) {
    let ly = 28 * fs;
    for (const g of courses) {
      const dim = chosen !== undefined && chosen !== g;
      out.push(`<g opacity="${dim ? 0.4 : 1}"><path d="M16 ${n1(ly)} H${n1(16 + 46 * fs)}" stroke="${g.color}" stroke-width="${n1(8 * fs)}" stroke-linecap="round"/>`);
      out.push(`<text x="${n1(28 + 46 * fs)}" y="${n1(ly + 5 * fs)}" font-size="${n1(T(16))}" font-weight="700" fill="${COLORS.ink}">${esc(g.course.name)}</text></g>`);
      ly += 30 * fs;
    }
  }

  /* ---------- Colonne de droite de la planche : titre, légende, profils ---------- */
  if (sheet) {
    const X = MAP_W + 20;
    const CW = W - X - 40;
    out.push(`<text x="${X}" y="62" font-size="38" font-weight="800" fill="${COLORS.ink}">${esc(network.name)}</text>`);
    out.push(
      `<text x="${X}" y="90" font-size="16" fill="${COLORS.muted}">${esc(
        `${fr(network.lengthM / 1000)} km de routes · ${junctions.length} carrefours${network.velodromes.length ? ` · ${network.velodromes.length} vélodrome` : ''}${lifts.length > cables.length ? ` · ${lifts.length - cables.length} ascenseur` : ''}${cables.length ? ` · ${cables.length} téléphérique` : ''} · pentes jusqu'à ${fr(Math.max(...courses.map((g) => g.maxGradePct)), 0)} %`,
      )}</text>`,
    );

    let y = 128;
    for (const g of courses) {
      out.push(`<path d="M${X} ${y} H${X + 46}" stroke="${g.color}" stroke-width="8" stroke-linecap="round"/>`);
      out.push(`<text x="${X + 60}" y="${y + 5}" font-size="16" font-weight="700" fill="${COLORS.ink}">${esc(g.course.name)}</text>`);
      y += 26;
    }
    const shared = [...inCourse.values()].find((o) => o.length > 1);
    if (shared) {
      out.push(`<path d="M${X} ${y} H${X + 46}" stroke="${shared[0]!.color}" stroke-width="8" stroke-linecap="round"/>`);
      out.push(`<path d="M${X} ${y} H${X + 46}" stroke="${shared[1]!.color}" stroke-width="8" stroke-dasharray="11 11"/>`);
      out.push(`<text x="${X + 60}" y="${y + 5}" font-size="16" fill="${COLORS.ink}">Route commune aux parcours</text>`);
      y += 26;
    }
    out.push(`<path d="M${X} ${y} H${X + 46}" stroke="${COLORS.road}" stroke-width="5" stroke-linecap="round"/>`);
    out.push(`<text x="${X + 60}" y="${y + 5}" font-size="16" fill="${COLORS.ink}">Route hors parcours (on y va en explorant)</text>`);
    y += 26;
    out.push(`<line x1="${X + 23}" y1="${y - 9}" x2="${X + 23}" y2="${y + 9}" stroke="${COLORS.ink}" stroke-width="4" stroke-linecap="round"/>`);
    out.push(`<text x="${X + 60}" y="${y + 5}" font-size="16" fill="${COLORS.ink}">Arche</text>`);
    out.push(`<circle cx="${X + 23}" cy="${y + 28}" r="9" fill="#D9483B" stroke="#fff" stroke-width="2"/><text x="${X + 23}" y="${y + 32}" font-size="11" font-weight="800" fill="#fff" text-anchor="middle">M</text>`);
    out.push(`<text x="${X + 60}" y="${y + 33}" font-size="16" fill="${COLORS.ink}">Marie, qui répare son vélo</text>`);
    out.push(`<circle cx="${X + 23}" cy="${y + 56}" r="9" fill="#F08A24" stroke="#fff" stroke-width="2"/><text x="${X + 23}" y="${y + 60}" font-size="11" font-weight="800" fill="#fff" text-anchor="middle">R</text>`);
    out.push(`<text x="${X + 60}" y="${y + 61}" font-size="16" fill="${COLORS.ink}">Richard, sur la roue arrière dans l’escalier</text>`);
    let extra = 0;
    if (network.velodromes.length) {
      out.push(`<g transform="translate(${X + 23} ${y + 88})">${velodromeIcon(courses.find((g) => g.course.id === 'velodrome')?.color ?? COLORS.road, 0.62)}</g>`);
      out.push(`<text x="${X + 60}" y="${y + 93}" font-size="16" fill="${COLORS.ink}">Vélodrome : on y tourne tant qu’on veut</text>`);
      extra = 36;
    }
    out.push(`<text x="${X}" y="${y + 94 + extra}" font-size="14" fill="${COLORS.muted}">Flèches : sens de marche · numéros : kilomètres de la boucle</text>`);

    y += 140 + extra;
    const PH = 150;
    for (const g of courses) {
      // L'échelle commune des Érables ; une vraie montagne, à ses vraies cotes, a la sienne (elle déborderait).
      const range = altitudeRange(courses, g);
      out.push(`<text x="${X}" y="${y + 12}" font-size="20" font-weight="800" fill="${g.color}">${esc(g.course.name)}</text>`);
      out.push(
        `<text x="${X}" y="${y + 32}" font-size="14" fill="${COLORS.muted}">${esc(
          `${fr(g.lengthM / 1000)} km · +${fr(Math.round(g.climbM / 10) * 10, 0)} m de montée · pente max ${fr(g.maxGradePct)} %`,
        )}</text>`,
      );
      out.push(profileChart(g, range, X, y + 58, CW, PH, 1, network.landmarks));
      y += PH + 118;
    }
    out.push(
      `<text x="${X}" y="${H - 18}" font-size="12" fill="${COLORS.muted}">Généré par « npm run map » d'après src/domain/sim/courses/ : à régénérer quand les routes changent.</text>`,
    );
  }

  out.push('</svg>');
  return { svg: out.join('\n'), width: W, height: H };
}
