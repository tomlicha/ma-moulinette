import * as THREE from 'three/webgpu';
import type { PlaceKind } from '../../domain/garage/showcase';

/**
 * Les objets posés dans la vitrine des défis : coupe dorée (étoile au sommet) ou argentée, médaille sur son socle au bout
 * d'un ruban en V, ou coupe cachée sous un drap frappé d'un « ? ». Chacun tient debout, l'origine sous son socle ;
 * `u` est la largeur de sa place.
 */

const WOOD = 0x5a3320;
const RIBBON = [0x2f6fd0, 0xf4f1ea] as const;
const VELVET = 0x8b4a63;

// Une lueur chaude commune : réunis en un maillage, l'or, l'argent et le bronze gardent une seule émission.
const shiny = (color: number) => new THREE.MeshStandardMaterial({ color, emissive: 0x2a1c08, roughness: 0.35, metalness: 0.25, flatShading: true });
const matte = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true });

type Add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z?: number) => THREE.Mesh;

const lathe = (profile: readonly (readonly [r: number, y: number])[], u: number, segments = 12) =>
  new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r * u, y * u)), segments);

/** Une étoile à cinq branches de rayon `r`, épaisse de `depth`, pointe en haut. */
function star(r: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(
    Array.from({ length: 10 }, (_, i) => {
      const a = Math.PI / 2 + (i * Math.PI) / 5;
      const k = i % 2 ? r * 0.45 : r;
      return new THREE.Vector2(Math.cos(a) * k, Math.sin(a) * k);
    }),
  );
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}

/** Le socle de bois à deux marches et sa plaque ; son dessus est à 0,2 `u`. */
function plinth(add: Add, plate: THREE.Material, u: number): void {
  const wood = matte(WOOD);
  add(new THREE.BoxGeometry(u * 0.66, u * 0.07, u * 0.46), wood, 0, u * 0.035);
  add(new THREE.BoxGeometry(u * 0.52, u * 0.13, u * 0.36), wood, 0, u * 0.135);
  add(new THREE.BoxGeometry(u * 0.28, u * 0.07, u * 0.02), plate, 0, u * 0.135, u * 0.185);
}

function cup(add: Add, u: number, gold: boolean): void {
  const m = shiny(gold ? 0xffd21f : 0xd3e4f7);
  plinth(add, m, u);
  const stem = gold ? 0.36 : 0.3; // pied et tige
  const y = 0.2 + stem; // le fond de la vasque
  add(lathe([[0, 0], [0.19, 0], [0.17, 0.05], [0.06, 0.11], [0.045, stem]], u), m, 0, u * 0.2);
  add(new THREE.IcosahedronGeometry(u * 0.085, 0), m, 0, u * (y - 0.09));
  add(lathe([[0, 0], [0.13, 0.02], [0.24, 0.14], [0.28, 0.34], [0.29, 0.56], [0.34, 0.58], [0.34, 0.63], [0.27, 0.63], [0.25, 0.54], [0, 0.5]], u), m, 0, u * y);
  // Les anses : un demi-anneau dont les deux bouts entrent dans la vasque.
  for (const sx of [-1, 1]) {
    add(new THREE.TorusGeometry(u * 0.15, u * 0.035, 5, 10, Math.PI), m, sx * u * 0.27, u * (y + 0.36)).rotation.z = (-sx * Math.PI) / 2;
  }
  if (!gold) return;
  // Le couvercle de la coupe légendaire : un dôme, sa boule, et l'étoile plantée dessus.
  add(lathe([[0.3, 0], [0.24, 0.07], [0.11, 0.12], [0.05, 0.13], [0.04, 0.2], [0, 0.2]], u), m, 0, u * (y + 0.62));
  add(star(u * 0.15, u * 0.06), m, 0, u * (y + 0.93));
}

function medal(add: Add, u: number): void {
  const bronze = shiny(0xd9833a);
  const bright = shiny(0xf6bd7c);
  plinth(add, bronze, u);
  const cy = 0.54;
  const disc = (r: number, d: number, m: THREE.Material, z: number) => (add(new THREE.CylinderGeometry(u * r, u * r, u * d, 20), m, 0, u * cy, u * z).rotation.x = Math.PI / 2);
  disc(0.35, 0.09, bronze, 0);
  disc(0.26, 0.05, bright, 0.04);
  add(star(u * 0.19, u * 0.04), bronze, 0, u * cy, u * 0.075);
  // Le ruban en V : deux pans rayés, de la barrette du haut jusqu'au dos de la médaille.
  for (const sx of [-1, 1]) {
    const tilt = -sx * 0.27;
    add(new THREE.BoxGeometry(u * 0.17, u * 0.72, u * 0.02), matte(RIBBON[0]), sx * u * 0.13, u * 1.14, -u * 0.04).rotation.z = tilt;
    add(new THREE.BoxGeometry(u * 0.05, u * 0.72, u * 0.022), matte(RIBBON[1]), sx * u * 0.13, u * 1.14, -u * 0.037).rotation.z = tilt;
  }
  add(new THREE.BoxGeometry(u * 0.62, u * 0.08, u * 0.06), bright, 0, u * 1.49, -u * 0.04);
}

/** Le drap : un profil de coupe, plissé vers le bas. */
function drape(u: number): THREE.BufferGeometry {
  const geo = lathe([[0.36, 0], [0.3, 0.14], [0.24, 0.46], [0.3, 0.78], [0.31, 1.0], [0.24, 1.14], [0.12, 1.21], [0, 1.23]], u, 16);
  const at = geo.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i);
    const z = at.getZ(i);
    const fold = 1 + 0.16 * Math.max(0, 1 - at.getY(i) / u) * Math.cos(Math.atan2(x, z) * 8);
    at.setXYZ(i, x * fold, at.getY(i), z * fold);
  }
  geo.computeVertexNormals();
  return geo;
}

function hidden(add: Add, u: number): void {
  plinth(add, matte(0x6d5a4a), u);
  add(drape(u), matte(VELVET), 0, u * 0.2);
  const m = new THREE.MeshStandardMaterial({ color: 0xffd36b, emissive: 0x5a4210, roughness: 0.6, flatShading: true });
  const z = u * 0.33;
  // Le « ? » : trois quarts d'anneau, de la gauche jusqu'en bas par la droite, sa tige et son point.
  add(new THREE.TorusGeometry(u * 0.13, u * 0.045, 4, 10, Math.PI * 1.5), m, 0, u * 1.08, z).rotation.z = -Math.PI / 2;
  add(new THREE.BoxGeometry(u * 0.085, u * 0.13, u * 0.07), m, 0, u * 0.9, z);
  add(new THREE.BoxGeometry(u * 0.095, u * 0.095, u * 0.07), m, 0, u * 0.73, z);
}

export function showcasePiece(kind: PlaceKind, u: number): THREE.Group {
  const item = new THREE.Group();
  const add: Add = (geo, m, x, y, z = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    item.add(mesh);
    return mesh;
  };
  if (kind === 'medal') medal(add, u);
  else if (kind === 'hidden') hidden(add, u);
  else cup(add, u, kind === 'gold');
  return item;
}
