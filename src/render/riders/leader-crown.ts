import * as THREE from 'three/webgpu';
import { LEADER_COLOR } from '../../shared/leader-color';

/** Distance, en m, en deçà de laquelle la couronne garde sa taille ; au-delà elle grandit, jusqu'à `MAX_SCALE` fois. */
const NEAR_M = 8;
const MAX_SCALE = 7;
/** Du centre du sprite au sommet de la couronne, en part de son côté : le dessin ne remplit pas tout le canevas. */
const TOP = 0.42;
const BOB_RATE = 2.4;

/** Côté du sprite, hauteur de son centre au-dessus de la tête et amplitude du flottement, en m, vus de `distanceM`. */
export function crownSize(distanceM: number): { side: number; lift: number; bob: number } {
  const k = Math.min(MAX_SCALE, Math.max(1, distanceM / NEAR_M));
  const side = 0.72 * k;
  return { side, lift: 0.3 + 0.08 * k + 0.34 * side, bob: 0.03 * k };
}

/** Trois pointes et une base, sur un canevas de 512 × 512. */
const CROWN = [[96, 366], [72, 150], [176, 244], [256, 112], [336, 244], [440, 150], [416, 366]] as const;

/** Le néon vide : voile sombre (lisible devant le ciel clair), lueur de couleur, cœur blanc. */
function drawCrown(c: CanvasRenderingContext2D, color: string): void {
  const path = () => {
    c.beginPath();
    CROWN.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x, y));
    c.closePath();
  };
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.save();
  c.shadowColor = 'rgba(12,8,28,.85)';
  c.shadowBlur = 34;
  c.strokeStyle = 'rgba(12,8,28,.34)';
  c.lineWidth = 58;
  path();
  c.stroke();
  c.restore();
  c.save();
  c.shadowColor = color;
  c.strokeStyle = color;
  for (const [blur, width] of [[60, 34], [30, 34], [12, 32]] as const) {
    c.shadowBlur = blur;
    c.lineWidth = width;
    path();
    c.stroke();
  }
  c.restore();
  c.strokeStyle = 'rgba(255,255,255,.95)';
  c.lineWidth = 10;
  path();
  c.stroke();
}

function crownTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  drawCrown(canvas.getContext('2d')!, LEADER_COLOR);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** La couronne du meneur : un sprite face à la caméra, qui flotte au-dessus de sa tête. */
export class LeaderCrown {
  readonly object: THREE.Sprite;
  private timeS = 0;

  constructor(texture: THREE.Texture = crownTexture()) {
    this.object = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }));
    this.object.visible = false;
  }

  /** Coiffe `head` vu depuis `eye` ; renvoie la hauteur (dans le monde) du sommet de la couronne. Sans tête, elle disparaît. */
  update(dtS: number, head: THREE.Vector3 | undefined, eye: THREE.Vector3): number | undefined {
    this.timeS += dtS;
    this.object.visible = head !== undefined;
    if (!head) return undefined;
    const { side, lift, bob } = crownSize(eye.distanceTo(head));
    this.object.position.set(head.x, head.y + lift + Math.sin(this.timeS * BOB_RATE) * bob, head.z);
    this.object.scale.setScalar(side);
    return this.object.position.y + TOP * side;
  }

  dispose(): void {
    this.object.material.map?.dispose();
    this.object.material.dispose();
  }
}
