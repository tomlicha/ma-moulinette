import * as THREE from 'three/webgpu';
import { atan, attribute, clamp, color, cos, dot, exp, float, floor, fract, length, mix, normalLocal, normalWorld, positionLocal, pow, sin, smoothstep, step, time, vec3 } from 'three/tsl';
import type Node from 'three/src/nodes/core/Node.js';
import { merge } from '../../core/geometry-utils';
import type { V } from './stardust';

/**
 * Les matières et les formes féeriques communes aux cabines et à leurs gares : l'or, le cristal, les étoiles, et le
 * plancher-galaxie.
 */

type Basic = THREE.MeshBasicNodeMaterial;
export const asColor = (n: unknown) => n as NonNullable<Basic['colorNode']>;
export const asPosition = (n: unknown) => n as NonNullable<Basic['positionNode']>;

/** L'or des armatures : éclairé d'en haut par sa seule matière, il se lit de jour comme en pleine galaxie. */
export function goldMaterial(): Basic {
  const mat = new THREE.MeshBasicNodeMaterial();
  const k = smoothstep(-0.7, 0.95, normalWorld.y.add(normalWorld.x.mul(0.55)));
  mat.colorNode = asColor(mix(color(0x8a5a2c), color(0xffe9a8), k));
  return mat;
}

/** Des lumières : la couleur de chaque sommet, poussée vers le blanc, qui respire doucement. */
export function glowMaterial(boost = 1.25): Basic {
  const mat = new THREE.MeshBasicNodeMaterial({ vertexColors: true });
  const breath = float(0.9).add(sin(time.mul(2.1).add(positionLocal.x.add(positionLocal.z).mul(1.7))).mul(0.12));
  mat.colorNode = asColor(attribute('color', 'vec3').mul(breath.mul(boost)));
  return mat;
}

/** Des astres : éclairés de côté par leur seule matière, avec un liseré pâle du côté de la nuit. */
export function planetMaterial(): Basic {
  const mat = new THREE.MeshBasicNodeMaterial({ vertexColors: true });
  const lit = smoothstep(-0.25, 0.95, dot(normalLocal, vec3(-0.6, 0.62, -0.5).normalize()));
  const rim = pow(float(1).sub(dot(normalLocal, vec3(0, 0.25, -1).normalize()).abs()), 3);
  mat.colorNode = asColor(attribute('color', 'vec3').mul(lit.mul(1.05).add(0.16)).add(color(0x8fb8ff).mul(rim.mul(0.22))));
  return mat;
}

/** Une couleur unie par sommet ; `shade` assombrit le bas de la forme, une ombre peinte une fois pour toutes. */
export function tinted(geo: THREE.BufferGeometry, hex: number, shade = 0): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const pos = geo.getAttribute('position');
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox!;
  const span = Math.max(1e-6, max.y - min.y);
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const k = 1 - shade * (1 - (pos.getY(i) - min.y) / span);
    col[i * 3] = c.r * k;
    col[i * 3 + 1] = c.g * k;
    col[i * 3 + 2] = c.b * k;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/** Une étoile à `points` branches, dans le plan vertical (x, y), centrée, épaisse de `depth`. */
export function starGeometry(points: number, outer: number, inner: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / points;
    // Une branche sur deux plus courte à partir de six : l'étoile scintille même immobile.
    const r = i % 2 ? inner : points >= 6 && i % 4 ? outer * 0.62 : outer;
    if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}

/** Des tubes le long de courbes, réunis. */
export function tubes(curves: THREE.Curve<THREE.Vector3>[], radius: number, segments: number, sides = 5): THREE.BufferGeometry {
  return merge(curves.map((c) => new THREE.TubeGeometry(c, segments, radius, sides, false)));
}

const hash = (x: Node<'float'>) => fract(sin(x).mul(43758.5453));

/**
 * Le plancher-galaxie : une spirale qui tourne lentement, des étoiles qui scintillent, une rose des vents dorée et un
 * anneau qui se remplit avec le trajet (`progress`, de 0 à 1). Pour une forme centrée sur l'axe, à plat (x, z), de rayon
 * `radius`.
 */
export function galaxyFloorMaterial(radius: number, progress: Node<'float'>, spin = 0.22): Basic {
  const px = positionLocal.x.div(radius);
  const pz = positionLocal.z.div(radius);
  const r = length(vec3(px, 0, pz));
  const a = atan(pz, px);
  const turned = a.add(time.mul(spin));

  const arms = pow(sin(turned.mul(2).add(r.mul(10.5))).mul(0.5).add(0.5), 3).mul(smoothstep(0.92, 0.1, r));
  const wisps = pow(sin(turned.mul(5).add(r.mul(23))).mul(0.5).add(0.5), 6).mul(smoothstep(0.85, 0.2, r));
  const core = exp(r.mul(r).mul(-22));
  const armColor = mix(color(0xff6fd0), color(0x45c8ff), smoothstep(0.18, 0.75, r));
  const galaxy = mix(color(0x1c0f48), color(0x0a0828), r)
    .add(armColor.mul(arms.mul(0.42)))
    .add(color(0x9a7bff).mul(wisps.mul(0.22)))
    .add(color(0xffd59a).mul(core.mul(0.32)));

  // Des étoiles semées dans la spirale, qui tournent avec elle.
  const q = vec3(cos(turned).mul(r), 0, sin(turned).mul(r)).mul(radius * 3.4);
  const cell = floor(q);
  const h = hash(dot(cell, vec3(12.9898, 78.233, 37.719)));
  const speck = smoothstep(0.42, 0.05, length(fract(q).sub(0.5).mul(vec3(1, 0, 1))))
    .mul(step(0.86, h))
    .mul(float(0.65).add(sin(time.mul(h.mul(6).add(1)).add(h.mul(300))).mul(0.35)));

  // La rose des vents : huit branches aux bords droits, quatre grandes et quatre petites, en filet d'or.
  const eighth = Math.PI / 4;
  const turnOfPoint = a.add(eighth / 2).div(eighth);
  const local = fract(turnOfPoint).sub(0.5).mul(eighth);
  const long = step(0.25, fract(floor(turnOfPoint).mul(0.5)));
  const tip = mix(float(0.58), float(0.36), long);
  const valley = 0.22;
  const point = vec3(r.mul(cos(local)), r.mul(sin(local).abs()), 0);
  const from = vec3(tip, 0, 0);
  const edge = vec3(float(valley * Math.cos(eighth / 2)), float(valley * Math.sin(eighth / 2)), 0).sub(from);
  const rel = point.sub(from);
  const along = clamp(dot(rel, edge).div(dot(edge, edge)), 0, 1);
  const rose = smoothstep(0.008, 0.002, length(rel.sub(edge.mul(along)))).mul(0.55);
  const ringAt = (at: number, w: number) => smoothstep(w, w * 0.4, r.sub(at).abs());

  // L'anneau du trajet : il se remplit depuis l'avant, dans le sens des aiguilles d'une montre.
  const turn = fract(atan(px.negate(), pz).div(2 * Math.PI).add(1));
  const filled = step(turn, progress);
  const beads = smoothstep(-0.35, 0.35, sin(turn.mul(2 * Math.PI * 48)));
  const track = ringAt(0.855, 0.034);
  const trackColor = mix(color(0x4a3f98).mul(0.8), color(0xffd56a).mul(1.35), filled).mul(beads.mul(0.6).add(0.4));

  const gold = color(0xffdf9a);
  const painted = galaxy
    .add(color(0xf4f0ff).mul(speck))
    .add(gold.mul(rose))
    .add(gold.mul(ringAt(0.955, 0.016).add(ringAt(0.77, 0.007).mul(0.7))));
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.colorNode = asColor(mix(painted, trackColor, track));
  return mat;
}

/** Un rond à plat de rayon `radius` et d'épaisseur `thick`, le dessus à y = 0. */
export function disc(radius: number, thick: number, segments = 48): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(radius, radius * 0.93, thick, segments).translate(0, -thick / 2, 0);
}

/** Une position qui tourne autour de l'axe vertical : `speed` (rad/s) et `phase` lus sur les sommets. */
export function orbiting(): V {
  const angle = time.mul(attribute('speed', 'float')).add(attribute('phase', 'float'));
  const c = cos(angle);
  const s = sin(angle);
  const bob = sin(time.mul(1.3).add(attribute('phase', 'float').mul(3))).mul(0.12);
  return vec3(positionLocal.x.mul(c).sub(positionLocal.z.mul(s)), positionLocal.y.add(bob), positionLocal.x.mul(s).add(positionLocal.z.mul(c))) as unknown as V;
}

/** Un attribut constant sur toute une forme (phase, vitesse d'un astre ou d'une lanterne). */
export function constant(geo: THREE.BufferGeometry, name: string, value: number): THREE.BufferGeometry {
  geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count).fill(value), 1));
  return geo;
}
