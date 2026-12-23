import * as THREE from 'three/webgpu';
import { centerOf, DESK, OBJECTS, ROOM, SCREEN_FACE } from '../../domain/garage/layout';
import { box, cylinder, paintedPlane, roundedSlab, solid } from './garage-parts';

/**
 * Le coin bureau du garage (docs/design/ordinateur.md) : le plateau sur ses deux tréteaux d'acier, le caisson à tiroirs,
 * l'écran sur son pied, le clavier, la souris, la tasse, l'enveloppe des nouveautés, le tabouret, le tapis, et
 * la roue de secours au mur.
 */
const C = {
  top: 0xb98d5a,
  edge: 0x8a6440,
  steel: 0x2f3540,
  bezel: 0x23272f,
  alu: 0xb9bfc6,
  drawer: 0x2f7396,
  drawerFront: 0x3a82a6,
  keys: 0xf4efe4,
  keyboard: 0xcfc9bd,
  accent: 0xc2410c,
  orange: 0xe8641c,
  felt: 0x3b4048,
  paper: 0xfffaf0,
  flap: 0xeadcbc,
  coffee: 0x4a2f1c,
  rug: 0x9b7d58,
  rugEdge: 0x7d6143,
  tyre: 0x1e2430,
  rim: 0xb9c2cc,
};

/** Une tige d'un point à l'autre (pieds du tabouret, rayons). */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, color: number, parent: THREE.Object3D): void {
  const d = b.clone().sub(a);
  const m = cylinder(r, d.length(), color, parent, 6);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
}
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Construit le coin bureau dans `root` et rend ce que la vue repeint (l'écran) ou montre à part (la pastille). */
export function buildDesk(root: THREE.Object3D, screenCanvas: HTMLCanvasElement) {
  const top = DESK.max[1];
  const [x0, x1] = [DESK.min[0], DESK.max[0]];
  const [z0, z1] = [DESK.min[2], DESK.max[2]];
  const [mx, , mz] = centerOf(DESK);

  // Le tapis sous le coin bureau, et son liseré.
  roundedSlab(1.02, 0.92, 0.004, 0.08, C.rugEdge, root).rotateX(-Math.PI / 2).position.set(mx - 0.02, 0.003, mz + 0.06);
  roundedSlab(0.94, 0.84, 0.004, 0.06, C.rug, root).rotateX(-Math.PI / 2).position.set(mx - 0.02, 0.006, mz + 0.06);

  // Le plateau, chant plus sombre dessous.
  roundedSlab(x1 - x0, z1 - z0, 0.022, 0.035, C.top, root).rotateX(-Math.PI / 2).position.set(mx, top - 0.011, mz);
  roundedSlab(x1 - x0 - 0.02, z1 - z0 - 0.02, 0.022, 0.03, C.edge, root).rotateX(-Math.PI / 2).position.set(mx, top - 0.033, mz);
  // Les deux tréteaux d'acier et la traverse arrière.
  for (const x of [x0 + 0.05, x1 - 0.035]) {
    for (const z of [z0 + 0.06, z1 - 0.07]) box(0.035, top - 0.06, 0.035, C.steel, x, (top - 0.06) / 2 + 0.012, z, root);
    box(0.045, 0.024, z1 - z0 - 0.06, C.steel, x, 0.012, mz, root);
    box(0.035, 0.035, z1 - z0 - 0.1, C.steel, x, top - 0.062, mz, root);
  }
  box(x1 - x0 - 0.1, 0.05, 0.02, C.steel, mx, 0.3, z0 + 0.06, root);

  // Le caisson à tiroirs, de la couleur de la penderie, sur roulettes.
  const [dx, dw, dz, dd] = [x1 - 0.22, 0.27, mz - 0.01, z1 - z0 - 0.14];
  box(dw, 0.5, dd, C.drawer, dx, 0.33, dz, root);
  for (let i = 0; i < 3; i++) {
    const y = 0.17 + i * 0.16;
    box(dw - 0.03, 0.14, 0.012, C.drawerFront, dx, y, dz + dd / 2 + 0.004, root);
    box(0.08, 0.016, 0.014, C.alu, dx, y + 0.035, dz + dd / 2 + 0.015, root);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cylinder(0.026, 0.02, C.tyre, root, 8).rotateZ(Math.PI / 2).position.set(dx + sx * (dw / 2 - 0.04), 0.036, dz + sz * (dd / 2 - 0.05));

  // L'écran : cadre fin aux coins arrondis, menton marqué de la roue, dos renflé, pied d'aluminium.
  const S = OBJECTS.computer;
  const [sx] = centerOf(S);
  const front = SCREEN_FACE.min[2] - 0.002;
  const [w, h] = [S.max[0] - S.min[0] - 0.02, S.max[1] - S.min[1]];
  roundedSlab(w, h, 0.018, 0.018, C.bezel, root).position.set(sx, S.min[1] + h / 2, front - 0.009);
  roundedSlab(w * 0.72, h * 0.62, 0.02, 0.05, C.bezel, root).position.set(sx, S.min[1] + h / 2 - 0.02, front - 0.027);
  cylinder(0.006, 0.004, C.accent, root, 10).rotateX(Math.PI / 2).position.set(sx, (S.min[1] + SCREEN_FACE.min[1]) / 2, front + 0.001);
  const screen = paintedPlane(SCREEN_FACE.max[0] - SCREEN_FACE.min[0], SCREEN_FACE.max[1] - SCREEN_FACE.min[1], screenCanvas, root);
  screen.mesh.position.set(...centerOf(SCREEN_FACE));
  rod(v(sx, top, front - 0.05), v(sx, S.min[1] + 0.09, front - 0.04), 0.022, C.alu, root);
  roundedSlab(0.24, 0.15, 0.012, 0.05, C.alu, root).rotateX(-Math.PI / 2).position.set(sx, top + 0.006, front - 0.045);

  // Le sous-main, le clavier (une touche orange) et la souris.
  roundedSlab(0.4, 0.17, 0.004, 0.02, C.felt, root).rotateX(-Math.PI / 2).position.set(2.65, top + 0.002, -0.055);
  roundedSlab(0.29, 0.11, 0.012, 0.012, C.keyboard, root).rotateX(-Math.PI / 2).position.set(2.6, top + 0.01, -0.06);
  for (let row = 0; row < 4; row++)
    for (let col = 0; col < 12; col++) {
      if (row === 3 && col > 2 && col < 9) continue; // la place de la barre d'espace
      const color = row === 2 && col === 11 ? C.accent : C.keys;
      box(0.019, 0.008, 0.02, color, 2.6 - 0.1265 + col * 0.023, top + 0.019, -0.096 + row * 0.024, root);
    }
  box(0.13, 0.008, 0.02, C.keys, 2.6, top + 0.019, -0.024, root);
  const mouse = solid(new THREE.IcosahedronGeometry(1, 1), C.keys, root);
  mouse.scale.set(0.026, 0.018, 0.04);
  mouse.position.set(2.8, top + 0.014, -0.05);
  box(0.006, 0.006, 0.018, C.felt, 2.8, top + 0.031, -0.065, root);

  // L'enveloppe des nouveautés, son rabat et son timbre ; sa pastille au coin.
  const E = OBJECTS.envelope;
  const [ex, , ez] = centerOf(E);
  const envelope = new THREE.Group();
  envelope.position.set(ex, top, ez);
  envelope.rotation.y = 0.25;
  root.add(envelope);
  const [ew, ed] = [E.max[0] - E.min[0] - 0.02, E.max[2] - E.min[2] - 0.02];
  box(ew, 0.008, ed, C.paper, 0, 0.004, 0, envelope);
  const flap = new THREE.Shape().moveTo(-ew / 2 + 0.004, ed / 2 - 0.004).lineTo(ew / 2 - 0.004, ed / 2 - 0.004).lineTo(0, -0.012);
  solid(new THREE.ShapeGeometry(flap), C.flap, envelope).rotateX(-Math.PI / 2).position.y = 0.0085;
  box(0.028, 0.002, 0.032, C.orange, ew / 2 - 0.028, 0.0095, -ed / 2 + 0.028, envelope);
  const newsDot = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 8), new THREE.MeshBasicMaterial({ color: C.accent }));
  newsDot.position.set(E.max[0] - 0.02, top + 0.028, E.min[2] + 0.015);
  root.add(newsDot);
  // La tasse de café.
  const mug = new THREE.Group();
  mug.position.set(2.11, top, -0.04);
  root.add(mug);
  cylinder(0.036, 0.075, C.orange, mug, 10).position.y = 0.0375;
  cylinder(0.029, 0.004, C.coffee, mug, 10).position.y = 0.075;
  solid(new THREE.TorusGeometry(0.022, 0.007, 5, 10), C.orange, mug).position.set(-0.04, 0.04, 0);

  // Le tabouret, à demi sorti.
  const [tx, tz] = [x0 + 0.24, z1 + 0.04];
  cylinder(0.15, 0.04, C.steel, root, 14).position.set(tx, 0.45, tz);
  cylinder(0.14, 0.035, C.orange, root, 14).position.set(tx, 0.486, tz);
  for (const [ax, az] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) rod(v(tx + ax * 0.07, 0.44, tz + az * 0.07), v(tx + ax * 0.12, 0.01, tz + az * 0.12), 0.015, C.steel, root);
  solid(new THREE.TorusGeometry(0.135, 0.008, 5, 16), C.alu, root).rotateX(Math.PI / 2).position.set(tx, 0.18, tz);

  // La roue de secours, pendue au mur de droite.
  const wheel = new THREE.Group();
  wheel.position.set(ROOM.halfWidth - 0.04, 1.6, -1.05);
  wheel.rotation.y = -Math.PI / 2;
  root.add(wheel);
  solid(new THREE.TorusGeometry(0.33, 0.028, 6, 28), C.tyre, wheel);
  solid(new THREE.TorusGeometry(0.296, 0.012, 4, 28), C.rim, wheel);
  cylinder(0.03, 0.06, C.alu, wheel, 8).rotateX(Math.PI / 2);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    rod(v(0, 0, 0), v(Math.cos(a) * 0.29, Math.sin(a) * 0.29, 0), 0.004, C.rim, wheel);
  }
  box(0.03, 0.06, 0.05, C.steel, 0, 0.35, -0.01, wheel);

  return { screen, newsDot, rugSpot: [mx, mz] as const };
}
