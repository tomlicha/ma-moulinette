/**
 * Le motif de la chaussette sur le personnage, celui de sa case au vestiaire (`ui/progress/piece-art-sock.ts`) : le nom à la
 * verticale, le bandeau à notre marque, ou le revers et les nervures aéro. Enroulé autour du tibia à la pose de liaison, il
 * suit donc la jambe dans toutes les poses et sur tous les modèles. Le talon et la pointe restent dans la chaussure.
 */
import * as THREE from 'three/webgpu';
import { atan, dot, float, fract, mix, positionGeometry, select, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { SockDesign } from '../../domain/progress/wardrobe/sock-design';

/**
 * Hauteur de la chaussette au-dessus de la cheville, en part du tibia (`tools/assets/avatar.ts`, `sockTop`). En part et
 * non en mètres : la compression des modèles met chacun à sa propre échelle, que ses os suivent.
 */
export const SOCK_OF_SHIN = 0.35;
/** Les motifs dans le numéro que lit le shader. */
export const SOCK_DESIGNS: readonly SockDesign[] = ['wordmark', 'band', 'aero'];

/** Dans le repère du squelette à la pose de liaison : la cheville et l'axe du tibia (vers le genou) de chaque jambe. */
export interface Legs {
  toBind: THREE.Matrix4;
  ankleL: THREE.Vector3;
  ankleR: THREE.Vector3;
  axisL: THREE.Vector3;
  axisR: THREE.Vector3;
  /** Hauteur de la chaussette, dans l'unité du maillage. */
  height: number;
}

const known = new WeakMap<THREE.Object3D, Legs>();

export function legsOf(object: THREE.Object3D): Legs {
  let legs = known.get(object);
  if (legs) return legs;
  const mesh = object as THREE.SkinnedMesh;
  const at = (bone: string): THREE.Vector3 | undefined => {
    const i = mesh.isSkinnedMesh ? mesh.skeleton.bones.findIndex((b) => b.name === bone) : -1;
    return i < 0 ? undefined : new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[i]!.clone().invert());
  };
  // Sans jambes (le vélo, les chaussures à part) : des chevilles hors d'atteinte, aucun motif.
  const far = new THREE.Vector3(0, -100, 0);
  const [ankleL, ankleR, kneeL, kneeR] = [at('foot_l') ?? far, at('foot_r') ?? far, at('shin_l'), at('shin_r')];
  const axis = (knee: THREE.Vector3 | undefined, ankle: THREE.Vector3) => knee?.clone().sub(ankle).normalize() ?? new THREE.Vector3(0, 1, 0);
  const height = kneeL ? SOCK_OF_SHIN * kneeL.distanceTo(ankleL) : 1;
  legs = { toBind: mesh.isSkinnedMesh ? mesh.bindMatrix : new THREE.Matrix4(), ankleL, ankleR, axisL: axis(kneeL, ankleL), axisR: axis(kneeR, ankleR), height };
  known.set(object, legs);
  return legs;
}

/* Le dessin en blanc sur noir, une couche par motif : rouge le nom sur la jambe, vert le nom du revers, bleu la marque. */
const W = 1024;
const H = 512;

function masks(): THREE.Texture {
  // Sans page (les tests) : rien d'imprimé.
  if (typeof document === 'undefined') return new THREE.DataTexture(new Uint8Array(4), 1, 1);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  /** Le nom, centré en (u, v), long de `length` pixels, tourné de `turn`. */
  const word = (ink: string, u: number, v: number, size: number, length: number, turn: number) => {
    g.save();
    g.translate(u * W, v * H);
    g.rotate(turn);
    g.font = `800 ${size}px system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif`;
    g.fillStyle = ink;
    g.scale(length / g.measureText('MOULINETTE').width, 1);
    g.fillText('MOULINETTE', 0, 0);
    g.restore();
  };
  word('#f00', 0.5, 0.45, 100, 0.54 * H, Math.PI / 2);
  word('#0f0', 0.5, 0.07, 52, 0.4 * W, 0);
  // Notre marque : deux cols, comme un M.
  g.strokeStyle = '#00f';
  g.lineWidth = 18;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  [[0, 1], [0.32, 0.15], [0.47, 0.6], [0.65, 0], [1, 1]].forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo']((0.39 + 0.22 * x!) * W, (0.29 + 0.14 * y!) * H));
  g.stroke();
  const made = new THREE.CanvasTexture(canvas);
  made.flipY = false;
  made.wrapS = THREE.RepeatWrapping;
  made.anisotropy = 4;
  return made;
}

let drawn: THREE.Texture | undefined;

type Vec3Node = ReturnType<typeof vec3>;

/** La couleur de la chaussette en ce point : `base` sa couleur, `accent` son ton qui tranche, `design` le rang de son motif. */
export function sockNode(base: Vec3Node, accent: Vec3Node, design: ReturnType<typeof float>): Vec3Node {
  drawn ??= masks();
  const legs = (read: (l: Legs) => THREE.Vector3) => uniform(new THREE.Vector3()).onObjectUpdate(({ object }) => read(legsOf(object!)));
  const toBind = uniform(new THREE.Matrix4()).onObjectUpdate(({ object }) => legsOf(object!).toBind);
  const at = toBind.mul(vec4(positionGeometry, 1)).xyz;
  const ankleL = legs((l) => l.ankleL);
  const ankleR = legs((l) => l.ankleR);
  const left = at.distance(ankleL).lessThan(at.distance(ankleR));
  const lateral = ankleL.sub(ankleR).normalize();
  const axis = select(left, legs((l) => l.axisL), legs((l) => l.axisR));
  const outer = select(left, lateral, lateral.negate());
  const rel = at.sub(select(left, ankleL, ankleR));
  const h = dot(rel, axis);
  const round = rel.sub(axis.mul(h));
  // Le flanc extérieur au milieu du dessin ; vers la droite de qui le regarde, pour que le nom ne se lise pas à l'envers.
  const u = atan(dot(round, axis.cross(outer)), dot(round, outer)).div(2 * Math.PI).add(0.5);
  const height = uniform(1).onObjectUpdate(({ object }) => legsOf(object!).height);
  const v = float(1).sub(h.div(height));
  const ink = texture(drawn, vec2(u, v));
  /** 1 entre les hauteurs `from` et `to` (0 : le haut de la chaussette), bords adoucis. */
  const between = (from: number, to: number) => smoothstep(from - 0.006, from + 0.006, v).mul(float(1).sub(smoothstep(to - 0.006, to + 0.006, v)));
  const band = between(0.22, 0.5);
  /** Le bas du revers plat, comme sur la case : un trait plus sombre. */
  const hem = float(1).sub(between(0.125, 0.145).mul(0.3));
  const wordmark = mix(base, accent, ink.r).mul(hem);
  const banded = mix(mix(base, accent, band), base, ink.b.mul(band)).mul(hem);
  const cuff = float(1).sub(smoothstep(0.134, 0.146, v));
  const ribs = between(0.16, 0.8).mul(float(1).sub(smoothstep(0.14, 0.22, fract(u.mul(34)))));
  const aero = mix(mix(base.mul(float(1).sub(ribs.mul(0.3))), base.mul(0.3), cuff), vec3(0.9, 0.9, 0.87), ink.g.mul(cuff));
  return select(design.lessThan(0.5), wordmark, select(design.lessThan(1.5), banded, aero)) as unknown as Vec3Node;
}
