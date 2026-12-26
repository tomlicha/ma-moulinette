import * as THREE from 'three/webgpu';
import type { Steps } from '../../shared/util/background';
import { attribute, color, float, mix, pow, sin, step, uniform, vec3 } from 'three/tsl';
import type { Edge } from '../../domain/course/network';
import { CORNER_M } from '../../domain/course/track';
import type { Tones } from '../core/ambiance';
import { faceted, merge } from '../core/geometry-utils';
import { mulberry32 } from '../core/noise';
import type { CabinPose } from './cable-car';
import { buildSkyElevator, GARE_RADIUS_M, type SkyElevator } from './cabins/sky-elevator';
import { junctionArms, type Arm } from './junction-shape';
import { skyCornerPoint, skyCorners, skyRibbonSpan, type SkyCorner } from './sky-corners';
import { sideOf, type WorldLayout } from './world-layout';

/**
 * La Route arc-en-ciel à l'image : un ruban de six bandes de couleur, du rouge au violet, suspendu dans le ciel, sans
 * garde-corps (des balises de lumière flottent à sa place), son dessous bleu nuit et ses bords lumineux. De nuit il
 * brille, avec une lumière qui court dans le sens de la marche ; de jour ses bandes sont pastel, comme un vrai
 * arc-en-ciel (`Ambiance.skyRoadGlow`). S'y ajoutent l'ascenseur céleste (`cabins/sky-elevator.ts`) et
 * les lieux du ciel : les anneaux de la Porte des nuages, l'îlot du Zénith, l'anneau de la Bascule.
 */

/** Les six bandes, du bord gauche au bord droit dans le sens de marche. */
export const BANDS = [0xff4f6a, 0xff9b33, 0xffd93d, 0x45d98a, 0x3fa2ff, 0x9a64ff];
/** Demi-largeur du ruban et épaisseur, en m à l'image. */
const HALF_M = 4;
const THICK_M = 0.7;
/** Pas du ruban le long de la route, en m. */
const STEP_M = 4;
/** Nombre de pas d'un coin rond. */
const CORNER_STEPS = 20;
/** Balises : tous les `BEACON_M` de chaque côté, flottant au-dessus du bord. */
const BEACON_M = 50;
/** Écart entre deux traits de la lumière qui court, en m. */
const FLOW_SPACING_M = 36;
const UNDER = new THREE.Color(0x1d1a45);
const RIM = new THREE.Color(0xfff3c4);

/** Phase de la lumière qui court, en radians, avancée à chaque image. */
const makePhase = () => uniform(0);

export interface SkyRoad {
  group: THREE.Group;
  /**
   * À chaque image : `speedMs` fait courir la lumière sur le ruban, `cabin` monte la cabine de l'ascenseur pendant que
   * le cycliste y est ; sans elle, elle reste où elle s'est arrêtée. `rider` : où est le cycliste.
   */
  update(dtS: number, speedMs: number, cabin?: CabinPose, rider?: { x: number; y: number; z: number }): void;
  /** Disques où le décor ne plante rien : sous la route du ciel là où elle passe bas (au départ du Sommet). */
  clearings: { x: number; z: number; r: number }[];
}

/** Matière du ruban : couleur par sommet, part lumineuse (`glowK`) et abscisse (`along`) pour la lumière qui court. */
function ribbonMaterial(tones: Tones, phase: ReturnType<typeof makePhase>): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.55, side: THREE.DoubleSide });
  const base = attribute('color', 'vec3');
  const k = attribute('glowK', 'float');
  const along = attribute('along', 'float');
  const glow = tones.skyRoadGlow;
  // De jour : bandes pastel éclairées par le soleil ; de nuit : la couleur vient de la lumière propre.
  mat.colorNode = mix(mix(base, vec3(1, 1, 1), 0.42), base.mul(0.3), glow) as unknown as NonNullable<THREE.MeshStandardNodeMaterial['colorNode']>;
  const run = pow(sin(along.mul((2 * Math.PI) / FLOW_SPACING_M).sub(phase)).mul(0.5).add(0.5), 8);
  mat.emissiveNode = base
    .mul(k)
    .mul(float(0.1).add(glow.mul(float(0.7).add(run.mul(0.9)))))
    // Le dessous (`glowK` presque nul) se voit d'en bas, sous la gare : une lueur violette, pas un trou noir dans le ciel.
    .add(vec3(0.2, 0.13, 0.46).mul(step(k, 0.5)).mul(glow).mul(run.mul(0.8).add(0.7))) as unknown as NonNullable<
    THREE.MeshStandardNodeMaterial['emissiveNode']
  >;
  return mat;
}

/** Une coupe du ruban au pas `i` : son axe à l'image, son cap, et son abscisse pour la lumière qui court. */
export type Section = (i: number) => { x: number; y: number; z: number; heading: number; s: number };

/** La part d'une route du ciel que son ruban couvre, de `from` à `to`. */
function* edgeRibbon(layout: WorldLayout, e: Edge, { from, to }: { from: number; to: number }): Steps<THREE.BufferGeometry> {
  const n = Math.max(2, Math.ceil((to - from) / STEP_M));
  return yield* ribbonGeometry(n, (i) => {
    const s = from + (i * (to - from)) / n;
    const p = e.pointAt(s);
    return { x: p.x, y: layout.skyY(e.altitudeAt(s)), z: p.z, heading: e.smoothHeadingAt(s), s };
  });
}

/** Un coin rond entre deux routes du ciel : les mêmes bandes, qui tournent. */
function* cornerRibbon(layout: WorldLayout, c: SkyCorner): Steps<THREE.BufferGeometry> {
  const first = c.into.lengthM - CORNER_M;
  // La lumière qui court est périodique : le coin l'étire ou la serre un peu pour la raccorder aussi à la route suivante.
  const last = CORNER_M + FLOW_SPACING_M * Math.round((first + CORNER_M) / FLOW_SPACING_M);
  return yield* ribbonGeometry(CORNER_STEPS, (i) => {
    const t = i / CORNER_STEPS;
    const p = skyCornerPoint(c, t);
    return { x: p.x, y: layout.skyY(p.altitude) - c.drop, z: p.z, heading: p.heading, s: first + t * (last - first) };
  });
}

/** Longueur de la pointe ronde, du raccord vers le nœud, en m. */
const TONGUE_M = 7;
const TONGUE_STEPS = 24;

/**
 * Au carrefour qui touche le sol, les six bandes avancent sur l'asphalte et finissent en un seul arrondi : une
 * demi-ellipse, les bandes du milieu plus longues que celles du bord.
 */
function tongueGeometry(layout: WorldLayout, arm: Arm): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const glowK: number[] = [];
  const along: number[] = [];
  const side = sideOf(arm.heading);
  const y = layout.skyY(arm.edge.altitudeAt(arm.s)) + 0.05;
  // Vers le nœud.
  const fx = -Math.cos(arm.heading);
  const fz = -Math.sin(arm.heading);
  // Le violet est à droite dans le sens de définition de la route : à contre-cap quand elle arrive au nœud.
  const flip = arm.s > arm.edge.lengthM / 2 ? -1 : 1;
  const c = new THREE.Color();
  const reach = (lat: number) => TONGUE_M * Math.sqrt(Math.max(0, 1 - (lat / HALF_M) ** 2));
  const w = (2 * HALF_M) / TONGUE_STEPS;
  for (let i = 0; i < TONGUE_STEPS; i++) {
    const lo = -HALF_M + i * w;
    const hi = lo + w;
    const band = BANDS.length - 1 - Math.floor(((i + 0.5) / TONGUE_STEPS) * BANDS.length);
    c.setHex(BANDS[band]!);
    const at = (lat: number, ahead: number) => [arm.at.x + side.x * lat * flip + fx * ahead, y, arm.at.z + side.z * lat * flip + fz * ahead];
    const [a, b, d, e] = [at(lo, 0), at(hi, 0), at(lo, reach(lo)), at(hi, reach(hi))];
    // Face avant vers le haut dans les deux sens, sinon la pointe s'assombrit.
    for (const v of flip < 0 ? [a, d, b, b, d, e] : [a, b, d, b, e, d]) {
      pos.push(...v!);
      col.push(c.r, c.g, c.b);
      glowK.push(1);
      along.push(arm.s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('glowK', new THREE.Float32BufferAttribute(glowK, 1));
  g.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
  // La matière est à deux faces : la normale se donne, elle ne dépend pas du sens des triangles.
  const normal = new Float32Array(pos.length);
  for (let i = 1; i < normal.length; i += 3) normal[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  return g;
}

/** Pas du ruban entre deux pauses : chacun appelle `section` une soixantaine de fois (≈ 0,3 ms), la tranche reste sous 3 ms. */
const STEPS_PER_SLICE = 8;

/** Un ruban de `n` pas : six bandes dessus, les deux bords, le dessous. */
export function* ribbonGeometry(n: number, section: Section): Steps<THREE.BufferGeometry> {
  // Par pas : une bande par couleur, deux bords et le dessous, soit (6 + 2 + 1) quads de 6 sommets.
  const verts = n * (BANDS.length + 3) * 6;
  const pos = new Float32Array(verts * 3);
  const col = new Float32Array(verts * 3);
  const glowK = new Float32Array(verts);
  const along = new Float32Array(verts);
  let v = 0;
  const c = new THREE.Color();
  /** Une coupe : son axe, la perpendiculaire au cap, son abscisse. Chaque coupe sert aux deux pas qui la bordent. */
  const cut = (i: number) => {
    const p = section(i);
    const side = sideOf(p.heading);
    return { x: p.x, y: p.y, z: p.z, sx: side.x, sz: side.z, s: p.s };
  };
  type Cut = ReturnType<typeof cut>;
  /** Un quad entre deux coupes ; chaque bord est un décalage latéral et une chute. Deux triangles, faces vers le haut pour le dessus. */
  const quad = (c0: Cut, c1: Cut, latA: number, dropA: number, latB: number, dropB: number, hex: THREE.Color, k: number) => {
    const emit = (cc: Cut, lat: number, drop: number) => {
      pos[v * 3] = cc.x + cc.sx * lat;
      pos[v * 3 + 1] = cc.y - drop;
      pos[v * 3 + 2] = cc.z + cc.sz * lat;
      col[v * 3] = hex.r;
      col[v * 3 + 1] = hex.g;
      col[v * 3 + 2] = hex.b;
      glowK[v] = k;
      along[v] = cc.s;
      v++;
    };
    emit(c0, latA, dropA);
    emit(c1, latA, dropA);
    emit(c0, latB, dropB);
    emit(c0, latB, dropB);
    emit(c1, latA, dropA);
    emit(c1, latB, dropB);
  };
  const w = (2 * HALF_M) / BANDS.length;
  let a = cut(0);
  for (let i = 0; i < n; i++) {
    if (i % STEPS_PER_SLICE === STEPS_PER_SLICE - 1) yield;
    const b = cut(i + 1);
    // Dessus : du bord droit (lat négatif) au bord gauche, la dernière bande (violet) à droite.
    BANDS.forEach((hex, band) => {
      const lo = -HALF_M + (BANDS.length - 1 - band) * w;
      quad(a, b, lo, 0, lo + w, 0, c.setHex(hex), 1);
    });
    // Bords lumineux et dessous sombre.
    for (const lat of [-HALF_M, HALF_M]) quad(a, b, lat, 0, lat, THICK_M, RIM, 1.2);
    quad(a, b, HALF_M, THICK_M, -HALF_M, THICK_M, UNDER, 0.06);
    a = b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('glowK', new THREE.BufferAttribute(glowK, 1));
  g.setAttribute('along', new THREE.BufferAttribute(along, 1));
  g.computeVertexNormals();
  return g;
}

/**
 * Matière lumineuse simple (balises, anneaux), sans éclairage : la couleur de chaque instance la multiplie (Three.js
 * le fait pour toute instance colorée). Un peu plus sourde de jour.
 */
function lightMaterial(tones: Tones): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.colorNode = vec3(1, 1, 1).mul(float(0.8).add(tones.skyRoadGlow.mul(0.2))) as unknown as NonNullable<THREE.MeshBasicNodeMaterial['colorNode']>;
  return mat;
}

/** Les balises : un prisme de lumière tous les `BEACON_M` de chaque côté, aux couleurs des bandes. */
function buildBeacons(layout: WorldLayout, tones: Tones): THREE.InstancedMesh {
  const spots: { x: number; y: number; z: number; c: number }[] = [];
  for (const e of layout.skyEdges) {
    for (let s = BEACON_M / 2, k = 0; s < e.lengthM; s += BEACON_M, k++) {
      const p = e.pointAt(s);
      const side = sideOf(e.headingAt(s));
      const y = layout.skyY(e.altitudeAt(s)) + 1.3;
      for (const lat of [-(HALF_M + 0.9), HALF_M + 0.9]) spots.push({ x: p.x + side.x * lat, y, z: p.z + side.z * lat, c: BANDS[k % BANDS.length]! });
    }
  }
  const geo = new THREE.OctahedronGeometry(0.38, 0).scale(1, 1.7, 1);
  const mesh = new THREE.InstancedMesh(geo, lightMaterial(tones), Math.max(1, spots.length));
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();
  spots.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, c.setHex(p.c));
  });
  mesh.count = spots.length;
  mesh.frustumCulled = false;
  return mesh;
}

/** Des anneaux de lumière en travers de la route `e`, aux abscisses `at`, de rayons `radii`. */
function gateRings(layout: WorldLayout, e: Edge, at: number[], radii: number[], tilt = 0): THREE.BufferGeometry[] {
  return at.map((s, i) => {
    const p = e.pointAt(s);
    const h = e.smoothHeadingAt(s);
    const r = radii[i]!;
    const ring = new THREE.TorusGeometry(r, 0.32, 5, 28);
    // Le tore est dans le plan xy : on le tourne face à la route (son axe le long du cap), centré au-dessus de la chaussée.
    ring.rotateZ(tilt);
    ring.rotateY(-h + Math.PI / 2);
    ring.translate(p.x, layout.skyY(e.altitudeAt(s)) + r * 0.55, p.z);
    return ring;
  });
}

/** Un îlot de roche flottant sous le Zénith, avec ses cristaux et une coupole d'observatoire. */
function zenithIsland(layout: WorldLayout, e: Edge): THREE.Group {
  const g = new THREE.Group();
  const rand = mulberry32(77);
  const p = e.from; // le Zénith est le départ de la Crête
  const h = e.headingAt(0);
  const side = sideOf(h);
  // À gauche de la route, au-dehors de la Spirale.
  const cx = p.x + side.x * 38;
  const cz = p.z + side.z * 38;
  const top = layout.skyY(p.altitude) - 2;
  const rock = faceted(new THREE.IcosahedronGeometry(1, 1));
  const pos = rock.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    // Dessus plat, dessous en pointe : un îlot.
    pos.setXYZ(i, pos.getX(i) * 22 * (0.85 + 0.3 * rand()), y > 0.2 ? 0 : y * 26 * (0.8 + 0.4 * rand()), pos.getZ(i) * 18 * (0.85 + 0.3 * rand()));
  }
  rock.computeVertexNormals();
  const stone = new THREE.Mesh(rock, new THREE.MeshStandardNodeMaterial({ color: 0x5b4f7a, roughness: 0.95, flatShading: true }));
  stone.position.set(cx, top, cz);
  g.add(stone);
  const crystals: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const a = rand() * Math.PI * 2;
    const r = 4 + rand() * 12;
    const hh = 3 + rand() * 6;
    crystals.push(new THREE.ConeGeometry(0.9 + rand() * 0.8, hh, 5).rotateZ((rand() - 0.5) * 0.5).translate(cx + Math.cos(a) * r, top + hh / 2, cz + Math.sin(a) * r));
  }
  const glass = new THREE.MeshStandardNodeMaterial({ color: 0xbfa8ff, roughness: 0.25, flatShading: true });
  glass.emissiveNode = color(0x9a64ff).mul(float(0.25)) as unknown as NonNullable<THREE.MeshStandardNodeMaterial['emissiveNode']>;
  g.add(new THREE.Mesh(merge(crystals), glass));
  const dome = new THREE.Mesh(
    faceted(new THREE.SphereGeometry(4, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)),
    new THREE.MeshStandardNodeMaterial({ color: 0xd8dbe8, roughness: 0.6, flatShading: true }),
  );
  dome.position.set(cx - side.x * 8, top, cz - side.z * 8);
  g.add(dome);
  return g;
}

export function* buildSkyRoadSteps(layout: WorldLayout, tones: Tones): Steps<SkyRoad> {
  const group = new THREE.Group();
  const phase = makePhase();
  const clearings: SkyRoad['clearings'] = [];
  if (layout.skyEdges.length) {
    const road = new THREE.Mesh(yield* ribbonMergedSteps(layout), ribbonMaterial(tones, phase));
    road.receiveShadow = true;
    road.frustumCulled = false;
    group.add(road, buildBeacons(layout, tones));

    // Les lieux du ciel.
    const ringGeos: THREE.BufferGeometry[] = [];
    const spiral = layout.skyEdges.find((e) => e.id === 'spirale');
    if (spiral) ringGeos.push(...gateRings(layout, spiral, [25, 50, 75, 100, 125], [10, 9, 8, 7.2, 6.6]));
    const plongee = layout.skyEdges.find((e) => e.id === 'plongee');
    if (plongee) ringGeos.push(...gateRings(layout, plongee, [45], [11], 0.25));
    if (ringGeos.length) {
      const rings = new THREE.InstancedMesh(merge(ringGeos), lightMaterial(tones), 1);
      rings.setMatrixAt(0, new THREE.Matrix4());
      rings.setColorAt(0, new THREE.Color(0xffd93d));
      rings.frustumCulled = false;
      group.add(rings);
    }
    const crete = layout.skyEdges.find((e) => e.id === 'crete');
    if (crete) group.add(zenithIsland(layout, crete));

    // Sous la route, là où elle passe bas (au départ du Sommet), le décor ne plante rien.
    for (const e of layout.skyEdges) {
      yield;
      for (const p of e.sample(15)) {
        if (p.altitude - layout.groundAlt(p.x, p.z) < 30) clearings.push({ x: p.x, z: p.z, r: 16 });
      }
    }
  }
  const lifts: SkyElevator[] = [];
  for (const l of layout.lifts.filter((l) => !l.def.lift!.cable)) {
    yield;
    lifts.push(buildSkyElevator(layout, l));
  }
  for (const l of lifts) group.add(l.group);

  return {
    group,
    clearings,
    update(dtS, speedMs, cabin, rider) {
      // La lumière court devant le cycliste, un peu plus vite que lui, et lentement à l'arrêt.
      phase.value += dtS * ((2 * Math.PI) / FLOW_SPACING_M) * (4 + speedMs * 1.4);
      for (const l of lifts) l.update(dtS, cabin, rider);
    },
  };
}

/** Le ruban de toutes les routes du ciel et leurs coins, en un seul maillage, avec ses attributs propres (que `merge` retirerait). */
function* ribbonMergedSteps(layout: WorldLayout): Steps<THREE.BufferGeometry> {
  const corners = skyCorners(layout.network);
  const parts: THREE.BufferGeometry[] = [];
  // À la gare du haut d'un ascenseur, la plateforme porte le cycliste : le ruban commence à son bord.
  const gares = new Set(layout.lifts.filter((l) => !l.def.lift!.cable).map((l) => l.to.id));
  for (const e of layout.skyEdges) {
    const span = skyRibbonSpan(corners, e);
    if (gares.has(e.from.id)) span.from = Math.max(span.from, GARE_RADIUS_M);
    if (gares.has(e.to.id)) span.to = Math.min(span.to, e.lengthM - GARE_RADIUS_M);
    parts.push(yield* edgeRibbon(layout, e, span));
    yield;
  }
  for (const c of corners) {
    parts.push(yield* cornerRibbon(layout, c));
    yield;
  }
  const tongues = [...layout.network.nodes.values()].filter((n) => !layout.skyNodes.has(n.id)).flatMap((n) => junctionArms(layout.network, n).filter((a) => a.sky));
  for (const a of tongues) {
    parts.push(tongueGeometry(layout, a));
    yield;
  }
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color', 'glowK', 'along']) {
    const size = parts[0]!.getAttribute(name).itemSize;
    const total = parts.reduce((n, p) => n + p.getAttribute(name).array.length, 0);
    const arr = new Float32Array(total);
    let o = 0;
    for (const p of parts) {
      arr.set(p.getAttribute(name).array as Float32Array, o);
      o += p.getAttribute(name).array.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  return out;
}
