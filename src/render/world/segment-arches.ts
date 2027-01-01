import { tr } from '../../shared/i18n/tr';
import * as THREE from 'three/webgpu';
import { attribute, texture as sample } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isSection, SEGMENTS, type Segment, type SegmentLeg } from '../../domain/segments/catalog';
import { climbCategory } from '../../domain/segments/category';
import { segmentFigures } from '../../domain/segments/format';
import { PALETTE } from '../core/palette';
import type { Edge, RoadNetwork } from '../../domain/course/network';
import { inCrossStreet, type Mouth } from './cross-streets';
import { ASPHALT_LIFT_M, ROAD_HALF, type WorldLayout } from './world-layout';
import { climbBanner, climbBody, climbPaint, climbRoadside, drawClimbBanner, drawRoadPaint } from './climb-arch';
import { drawSprintBanner, sprintBanner, sprintBarriers, sprintBody, sprintFlags, sprintPaint, neonMaterial, type RoadBefore } from './sprint-arch';
import { WORLDS } from '../../domain/course/courses/worlds';

/**
 * Les arches des segments (docs/design/segments.md) : au départ et à l'arrivée, la ligne peinte sur la route (en damier à
 * l'arrivée). Une montée a son boudin à pois (climb-arch.ts), le départ d'un sprint son arche verte (sprint-arch.ts), son
 * arrivée un portique vert. Rien à voir avec les portes lumineuses d'une séance. Le texte se lit du côté d'où l'on arrive.
 */
export interface SegmentMark {
  segmentId: string;
  /** `lap` : un tour de piste, départ et arrivée à la fois. */
  at: 'start' | 'finish' | 'lap';
  edgeId: string;
  s: number;
  forward: boolean;
  text: string;
}

/** Une arche se voit d'aussi loin, en m. */
export const SEGMENT_ARCH_REACH_M = 600;

const POST_X = ROAD_HALF + 0.9;
const POST_M = 0.45;
const TOP_M = 6.3;
const BANNER_W = 2 * POST_X + POST_M;
/** Une case de la planche de textes, en pixels : la banderole en garde les proportions. */
const CELL_W = 640;
const CELL_H = 128;
const COLUMNS = 2;
/** Bord de la banderole laissé à pois ou vert autour du texte, en m. */
const BORDER_M = 0.22;
/** Le texte, aux proportions de sa case (sans quoi il s'écrase). */
const TEXT_W = BANNER_W - 2 * BORDER_M;
const TEXT_H = TEXT_W * (CELL_H / CELL_W);
const BANNER_H = TEXT_H + 2 * BORDER_M;
const RED = 0xe0182d;
const GREEN = 0x15a04a;

const isLap = ({ legs }: Segment) => {
  const [first, last] = [legs[0]!, legs[legs.length - 1]!];
  const a = WORLDS.edges.get(first.edgeId)!;
  const b = WORLDS.edges.get(last.edgeId)!;
  return (first.forward ? a.from : a.to) === (last.forward ? b.to : b.from) && first.from === 0 && Math.abs(last.to - b.lengthM) < 1e-6;
};

const startOf = (leg: SegmentLeg) => (leg.forward ? leg.from : leg.to);
const endOf = (leg: SegmentLeg) => (leg.forward ? leg.to : leg.from);

/** Les arches à poser : les segments dont toutes les routes sont dans le monde affiché. */
export function segmentMarks(edges: ReadonlySet<string>): SegmentMark[] {
  // Ni pour un tour complet, sous l'arche d'arrivée de son parcours, ni pour les virages, que leurs panneaux disent.
  return SEGMENTS.filter((s) => isSection(s.kind) && s.legs.every((l) => edges.has(l.edgeId))).flatMap((segment): SegmentMark[] => {
    const first = segment.legs[0]!;
    const last = segment.legs[segment.legs.length - 1]!;
    const mark = (at: SegmentMark['at'], leg: SegmentLeg, s: number, text: string) => ({ segmentId: segment.id, at, edgeId: leg.edgeId, s, forward: leg.forward, text });
    if (isLap(segment)) return [mark('lap', first, startOf(first), tr('TOUR · DÉPART / ARRIVÉE'))];
    return [
      mark('start', first, startOf(first), tr('DÉPART · {name} · {segment}', { name: segment.name, segment: segmentFigures(segment) })),
      mark('finish', last, endOf(last), tr('ARRIVÉE · {name}', { name: segment.name })),
    ];
  });
}

interface RoadPoint {
  edge: Edge;
  s: number;
  forward: boolean;
}

/** Le point à `back` m avant une marque ; au-delà du début de sa route, sur celle qui arrive le plus dans son axe. */
function upstream(network: RoadNetwork, mark: SegmentMark, back: number): RoadPoint | undefined {
  let edge = network.edges.get(mark.edgeId)!;
  let { s, forward } = mark;
  for (;;) {
    const at = s - (forward ? back : -back);
    if (at >= 0 && at <= edge.lengthM) return { edge, s: at, forward };
    back -= forward ? s : edge.lengthM - s;
    const node = forward ? edge.from : edge.to;
    const heading = edge.headingAt(forward ? 0 : edge.lengthM) + (forward ? 0 : Math.PI);
    // Au-delà de 60°, ce n'est plus la suite de la route : le bord s'arrête là.
    let straightest = 0.5;
    let next: { edge: Edge; forward: boolean } | undefined;
    for (const other of network.incident(node.id)) {
      if (other === edge || other.isLift) continue;
      const arrives = other.to.id === node.id;
      const cos = Math.cos((arrives ? other.headingAt(other.lengthM) : other.headingAt(0) + Math.PI) - heading);
      if (cos > straightest) [straightest, next] = [cos, { edge: other, forward: arrives }];
    }
    if (!next) return undefined;
    ({ edge, forward } = next);
    s = forward ? edge.lengthM : 0;
  }
}

/** Les abords d'une arche (barrières et oriflammes, avant la ligne) où rien ne doit se garer ni se poser en ville : des disques sur l'axe. */
export function archClearings(layout: WorldLayout): { x: number; z: number; r: number }[] {
  const reach = Array.from({ length: 19 }, (_, i) => 4 * i - 1);
  return segmentMarks(new Set(layout.network.edges.keys())).filter((m) => m.at !== 'lap').flatMap((mark) =>
    reach.flatMap((back) => {
      const point = upstream(layout.network, mark, back);
      return point ? [{ ...point.edge.pointAt(point.s), r: 5.5 }] : [];
    }),
  );
}

/** Canevas d'une texture, s'il y a un DOM (les tests n'en ont pas). */
function texture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture | undefined {
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** Pois rouges en quinconce sur blanc, raccordables. */
function polkaTexture(): THREE.CanvasTexture | undefined {
  const tex = texture(128, 128, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = hex(RED);
    for (const [x, y] of [[64, 64], [0, 0], [128, 0], [0, 128], [128, 128]] as const) {
      ctx.beginPath();
      ctx.arc(x, y, 29, 0, 2 * Math.PI);
      ctx.fill();
    }
  });
  if (tex) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function checkers(ctx: CanvasRenderingContext2D, y: number, height: number, width: number) {
  const size = height / 2;
  for (let row = 0; row < 2; row++)
    for (let col = 0; col * size < width; col++) {
      ctx.fillStyle = (row + col) % 2 ? '#ffffff' : '#14171c';
      ctx.fillRect(col * size, y + row * size, size, size);
    }
}

const isSprintStart = (mark: SegmentMark) => mark.at === 'start' && SEGMENTS.find((s) => s.id === mark.segmentId)!.kind === 'sprint';

/**
 * La route avant la ligne d'une marque, dans le repère de son arche. Avec `lat` (écart à l'axe d'un objet du bord),
 * rien si la place est prise par une autre route ou une rue transversale.
 */
function roadBefore(layout: WorldLayout, mark: SegmentMark, arch: THREE.Object3D, mouths: readonly Mouth[]): RoadBefore {
  arch.updateMatrix();
  const inverse = arch.matrix.clone().invert();
  return (backM, lat) => {
    const point = upstream(layout.network, mark, backM);
    if (!point) return undefined;
    const { edge, s, forward } = point;
    const p = edge.pointAt(s);
    const y = layout.roadY(edge.id, edge.altitudeAt(s), p.x, p.z);
    const heading = edge.headingAt(s) + (forward ? 0 : Math.PI);
    const rise = edge.altitudeAt(s + (forward ? 1 : -1)) - edge.altitudeAt(s);
    const at = new THREE.Object3D();
    at.position.set(p.x, y, p.z);
    at.lookAt(p.x + Math.cos(heading), y + rise, p.z + Math.sin(heading));
    at.updateMatrix();
    if (lat !== undefined) {
      // Les deux bouts et le milieu d'un panneau de 2 m.
      const taken = [-1, 0, 1].some((z) => {
        const spot = new THREE.Vector3(lat, 0, z).applyMatrix4(at.matrix);
        return layout.nearestRoad(spot.x, spot.z).dist < ROAD_HALF + 0.3 || inCrossStreet(mouths, spot.x, spot.z, 0.6);
      });
      if (taken) return undefined;
    }
    return inverse.clone().multiply(at.matrix);
  };
}

/** Toutes les banderoles sur une planche : un seul matériau de texte pour le monde. */
function textAtlas(marks: readonly SegmentMark[]): THREE.CanvasTexture | undefined {
  const rows = Math.ceil(marks.length / COLUMNS);
  return texture(COLUMNS * CELL_W, rows * CELL_H, (ctx) => {
    marks.forEach((mark, i) => {
      const x = (i % COLUMNS) * CELL_W;
      const y = Math.floor(i / COLUMNS) * CELL_H;
      ctx.save();
      ctx.translate(x, y);
      const segment = SEGMENTS.find((s) => s.id === mark.segmentId)!;
      const category = climbCategory(segment);
      if (category) {
        const figures = mark.at === 'start' ? mark.text.split(' · ').slice(2).join(' · ') : '';
        drawClimbBanner(ctx, CELL_W, CELL_H, { name: segment.name, sub: figures ? tr('DÉPART · {figures}', { figures }) : tr('ARRIVÉE'), category, finish: mark.at === 'finish' });
        ctx.restore();
        return;
      }
      if (isSprintStart(mark)) {
        const [, name, figures] = mark.text.split(' · ');
        drawSprintBanner(ctx, CELL_W, CELL_H, name!, figures!);
        ctx.restore();
        return;
      }
      // Reste l'arrivée d'un sprint.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, CELL_W, CELL_H);
      checkers(ctx, 0, 22, CELL_W);
      checkers(ctx, CELL_H - 22, 22, CELL_W);
      ctx.fillStyle = `#${PALETTE.gantry.getHexString()}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 58px "Barlow Condensed", "Arial Narrow", "Segoe UI", system-ui, sans-serif';
      ctx.fillText(mark.text, CELL_W / 2, CELL_H / 2 + 2, CELL_W - 32);
      ctx.restore();
    });
  });
}

/** `mouths` : les rues transversales de la ville, devant lesquelles les barrières s'interrompent. */
export function buildSegmentArches(layout: WorldLayout, mouths: readonly Mouth[] = []): THREE.Group {
  const group = new THREE.Group();
  group.name = 'segment-arches';
  // Le vélodrome a déjà son portique d'arrivée et sa ligne peinte : une seconde arche les masquerait.
  const marks = segmentMarks(new Set(layout.network.edges.keys())).filter((m) => m.at !== 'lap');
  if (!marks.length) return group;

  const rows = Math.ceil(marks.length / COLUMNS);
  const atlas = textAtlas(marks);
  const polka = polkaTexture();
  // Les montées : les pois de la texture, teintés par sommet, avec un peu de leur propre lumière pour rester vifs à contre-jour.
  const climb = new THREE.MeshStandardNodeMaterial({ vertexColors: true, ...(polka ? { map: polka } : {}), roughness: 0.55, side: THREE.DoubleSide });
  climb.emissiveNode = (polka ? sample(polka).rgb.mul(attribute('color', 'vec3')) : attribute('color', 'vec3')).mul(0.3);
  const writing = texture(512, 256, (ctx) => drawRoadPaint(ctx, 512, 256));
  const painted = new THREE.MeshStandardNodeMaterial({ ...(writing ? { map: writing } : {}), transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const sprint = new THREE.MeshStandardNodeMaterial({ color: GREEN, roughness: 0.6 });
  // Sans éclairage : la banderole se lit aussi à contre-jour.
  const text = new THREE.MeshBasicNodeMaterial(atlas ? { map: atlas } : { color: 0xffffff });
  text.toneMapped = false;
  const paint = new THREE.MeshStandardNodeMaterial({ color: 0xf4f6f8, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const squares = texture(448, 64, (ctx) => checkers(ctx, 0, 64, 448)); // 7 m × 1 m : des carrés de 50 cm
  const checkered = squares ? new THREE.MeshStandardNodeMaterial({ map: squares, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }) : paint;

  // Les géométries, communes à toutes les arches.
  const frame = mergeGeometries([
    new THREE.BoxGeometry(POST_M, TOP_M, POST_M).translate(-POST_X, TOP_M / 2, 0),
    new THREE.BoxGeometry(POST_M, TOP_M, POST_M).translate(POST_X, TOP_M / 2, 0),
    new THREE.BoxGeometry(BANNER_W, BANNER_H, 0.3).translate(0, TOP_M - BANNER_H / 2, 0),
  ])!;
  const hill = climbBody();
  const line = new THREE.PlaneGeometry(2 * ROAD_HALF, 1).rotateX(-Math.PI / 2);
  const inflatable = sprintBody();
  // Deux faces : les voiles des oriflammes se voient aussi de dos.
  const vinyl = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.45, side: THREE.DoubleSide });
  // Le sprint arrive souvent à contre-jour : un peu de sa propre lumière garde le vert et le jaune francs.
  vinyl.emissiveNode = attribute('color', 'vec3').mul(0.42);
  const chevrons = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const neon = neonMaterial();

  marks.forEach((mark, i) => {
    const segment = SEGMENTS.find((s) => s.id === mark.segmentId)!;
    const edge = layout.network.edges.get(mark.edgeId)!;
    const arch = new THREE.Group();
    arch.name = `segment-${mark.at}-${mark.segmentId}`;
    arch.userData.reachM = SEGMENT_ARCH_REACH_M;

    const inflated = isSprintStart(mark);
    const uphill = segment.kind === 'climb';
    const body = new THREE.Mesh(inflated ? inflatable : uphill ? hill : frame, inflated ? vinyl : uphill ? climb : sprint);
    body.name = 'body';
    body.castShadow = true;

    // Case de la planche : u de gauche à droite, v du bas vers le haut (la première rangée est en haut).
    const u0 = (i % COLUMNS) / COLUMNS;
    const u1 = u0 + 1 / COLUMNS;
    const v1 = 1 - Math.floor(i / COLUMNS) / rows;
    const v0 = v1 - 1 / rows;
    let banner: THREE.BufferGeometry;
    if (inflated) banner = sprintBanner(u0, u1, v0, v1);
    else if (uphill) banner = climbBanner(u0, u1, v0, v1);
    else {
      const plane = new THREE.PlaneGeometry(TEXT_W, TEXT_H);
      plane.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v1, u1, v1, u0, v0, u1, v0], 2));
      // L'arche regarde dans le sens de la marche (+z) : le texte, tourné vers -z, fait face à qui arrive.
      banner = plane.rotateY(Math.PI).translate(0, TOP_M - BANNER_H / 2, -0.16);
    }
    const face = new THREE.Mesh(banner, text);
    face.name = 'text';
    arch.add(body, face);

    const p = edge.pointAt(mark.s);
    const heading = edge.headingAt(mark.s) + (mark.forward ? 0 : Math.PI);
    const y = layout.roadY(edge.id, edge.altitudeAt(mark.s), p.x, p.z);
    arch.position.set(p.x, y, p.z);
    arch.lookAt(p.x + Math.cos(heading), y, p.z + Math.sin(heading));
    if (inflated) {
      const road = roadBefore(layout, mark, arch, mouths);
      // Oriflammes et barrières en un seul objet à dessiner.
      const flags = new THREE.Mesh(mergeGeometries([sprintFlags(road), sprintBarriers(road)].filter((g) => g.hasAttribute('position')))!, vinyl);
      flags.name = 'flags';
      flags.castShadow = true;
      const ground = sprintPaint(road);
      const paintwork = new THREE.Mesh(ground.paint, chevrons);
      paintwork.name = 'line';
      paintwork.receiveShadow = true;
      const lights = new THREE.Mesh(ground.neon, neon);
      lights.name = 'neon';
      arch.add(flags, paintwork, lights);
    } else {
      const strip = new THREE.Mesh(line, mark.at === 'finish' ? checkered : paint);
      strip.name = 'line';
      // La bande suit la pente de la route dans le sens de la marche.
      const rise = (edge.altitudeAt(mark.s + (mark.forward ? 1 : -1)) - edge.altitudeAt(mark.s - (mark.forward ? 1 : -1))) / 2;
      strip.rotation.x = -Math.atan(rise);
      strip.position.y = ASPHALT_LIFT_M + 0.015;
      strip.receiveShadow = true;
      arch.add(strip);
      // L'arrivée d'un sprint a ses barrières aussi.
      if (!uphill) {
        const side = new THREE.Mesh(sprintBarriers(roadBefore(layout, mark, arch, mouths)), vinyl);
        side.name = 'roadside';
        side.castShadow = true;
        arch.add(side);
      }
    }
    if (uphill) {
      const road = roadBefore(layout, mark, arch, mouths);
      const side = new THREE.Mesh(climbRoadside(road), climb);
      side.name = 'roadside';
      side.castShadow = true;
      arch.add(side);
      if (mark.at === 'start') {
        const cheers = new THREE.Mesh(climbPaint(road), painted);
        cheers.name = 'paint';
        cheers.receiveShadow = true;
        arch.add(cheers);
      }
    }
    group.add(arch);
  });
  return group;
}
