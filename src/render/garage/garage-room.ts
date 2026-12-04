import * as THREE from 'three/webgpu';
import { centerOf, DESK, OBJECTS, ROOM, type Box } from '../../domain/garage/layout';

/**
 * Le décor du garage (docs/design/accueil-garage.md), d'après le plan de `domain/garage/layout.ts` : la pièce et ses
 * meubles en volumes simples, à facettes, dans la palette crème et ocre du jeu. Le vélo et le personnage sont ajoutés
 * par la vue. Ce module construit ; il n'anime rien : il rend les pièces que la vue fait bouger (portes du placard,
 * porte du garage) et les plans qu'elle peint (tableau, affiche, écran).
 */

const C = {
  wall: 0xf3e6cf,
  sideWall: 0xe8d6b6,
  floor: 0xc8b79a,
  outside: 0xb9aa8c,
  skirting: 0xd4bf99,
  wood: 0xa0805a,
  woodDark: 0x7d6143,
  locker: 0x6f8fa8,
  lockerDoor: 0x7e9db5,
  lockerIn: 0x2f3a4a,
  carton: 0xd9b98a,
  metal: 0x9aa3ae,
  dark: 0x2f3640,
  darker: 0x1e2430,
  mat: 0x3a4150,
  accent: 0xc2410c,
  bottle: 0x3b82c4,
  white: 0xfbfbf7,
  door: 0xd9c9ae,
  glass: 0xffe9b0,
};

const materials = new Map<number, THREE.MeshStandardMaterial>();
const mat = (color: number) => {
  let m = materials.get(color);
  if (!m) materials.set(color, (m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, flatShading: true })));
  return m;
};

function box(w: number, h: number, d: number, color: number, x: number, y: number, z: number, parent: THREE.Object3D): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function cylinder(r: number, h: number, color: number, parent: THREE.Object3D, seg = 12): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat(color));
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Un plan peint (tableau, affiche, écran) : sa texture vient d'un canevas que la vue redessine. */
function paintedPlane(w: number, h: number, canvas: HTMLCanvasElement, parent: THREE.Object3D): { mesh: THREE.Mesh; texture: THREE.CanvasTexture } {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 }));
  mesh.receiveShadow = true;
  parent.add(mesh);
  return { mesh, texture };
}

const size = (b: Box) => [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]] as const;

/** Tirets posés au sol autour de `b` : la place d'un appareil pas encore installé. */
function ghost(b: Box, parent: THREE.Object3D): THREE.Group {
  const g = new THREE.Group();
  const [w, , d] = size(b);
  const [cx, , cz] = centerOf(b);
  const m = new THREE.MeshBasicMaterial({ color: 0x8a7a5c, transparent: true, opacity: 0.75 });
  const dash = 0.12;
  const gap = 0.08;
  const edge = (len: number, horizontal: boolean, at: number) => {
    for (let t = -len / 2 + dash / 2; t < len / 2; t += dash + gap) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(horizontal ? dash : 0.025, horizontal ? 0.025 : dash), m);
      s.rotation.x = -Math.PI / 2;
      s.position.set(horizontal ? cx + t : cx + at, 0.004, horizontal ? cz + at : cz + t);
      g.add(s);
    }
  };
  edge(w, true, -d / 2);
  edge(w, true, d / 2);
  edge(d, false, -w / 2);
  edge(d, false, w / 2);
  parent.add(g);
  return g;
}

export interface GarageRoom {
  root: THREE.Group;
  /** Portes du placard : pivots à tourner autour de y (0 fermées). */
  lockerDoors: [THREE.Object3D, THREE.Object3D];
  board: { mesh: THREE.Mesh; texture: THREE.CanvasTexture };
  poster: { mesh: THREE.Mesh; texture: THREE.CanvasTexture };
  screen: { mesh: THREE.Mesh; texture: THREE.CanvasTexture };
  /** Le home trainer seul (le vélo s'y pose), le tapis, et leurs places vides en tirets. */
  trainer: THREE.Group;
  treadmill: THREE.Group;
  ghostTrainer: THREE.Group;
  ghostTreadmill: THREE.Group;
  /** Le point rouge sur l'enveloppe : des nouveautés attendent. */
  newsDot: THREE.Mesh;
  /** La porte du garage (relevée quand d'autres roulent) et la lumière du dehors derrière. */
  garageDoor: THREE.Object3D;
  outsideGlow: THREE.Mesh;
  /** Où poser le vélo : l'axe arrière du trainer, et le cap du vélo (roue avant vers +x). */
  bikeAt: THREE.Vector3;
}

export function buildGarageRoom(canvases: { board: HTMLCanvasElement; poster: HTMLCanvasElement; screen: HTMLCanvasElement }): GarageRoom {
  const root = new THREE.Group();
  const W = ROOM.halfWidth;
  const H = ROOM.height;

  // La pièce : sol (prolongé dehors, vers la caméra), mur du fond, murs de côté, plinthe.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(2 * W, ROOM.front - ROOM.back), mat(C.floor));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, (ROOM.front + ROOM.back) / 2);
  floor.receiveShadow = true;
  root.add(floor);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(4 * W, 8), mat(C.outside));
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, -0.002, ROOM.front + 4);
  apron.receiveShadow = true;
  root.add(apron);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(2 * W, H), mat(C.wall));
  back.position.set(0, H / 2, ROOM.back);
  back.receiveShadow = true;
  root.add(back);
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.front - ROOM.back, H), mat(C.sideWall));
    wall.rotation.y = -side * Math.PI / 2;
    wall.position.set(side * W, H / 2, (ROOM.front + ROOM.back) / 2);
    wall.receiveShadow = true;
    root.add(wall);
    box(0.04, 0.12, ROOM.front - ROOM.back, C.skirting, side * (W - 0.02), 0.06, (ROOM.front + ROOM.back) / 2, root);
    // Le chant du mur, côté rue : la maquette de maison coupée.
    box(0.12, H, 0.12, C.woodDark, side * (W + 0.06), H / 2, ROOM.front, root);
  }
  box(2 * W, 0.12, 0.04, C.skirting, 0, 0.06, ROOM.back + 0.02, root);
  box(2 * W + 0.24, 0.14, 0.14, C.woodDark, 0, H, ROOM.front, root);
  // Lattes du mur du fond.
  for (let y = 0.6; y < H; y += 0.6) box(2 * W, 0.012, 0.01, 0xe4d1b0, 0, y, ROOM.back + 0.006, root);

  // Le placard du matériel.
  const L = OBJECTS.locker;
  const [lw, lh, ld] = size(L);
  const [lx, , lz] = centerOf(L);
  box(lw, lh, ld, C.locker, lx, lh / 2, lz, root);
  box(lw - 0.06, lh - 0.12, 0.02, C.lockerIn, lx, lh / 2, L.max[2] + 0.002, root);
  for (const [y, w] of [[0.55, 0.5], [1.05, 0.62], [1.5, 0.4]] as const) {
    box(lw - 0.08, 0.025, ld - 0.1, C.wood, lx, y, lz + 0.02, root);
    box(w * 0.5, 0.22, 0.3, C.carton, lx - 0.12, y + 0.125, lz, root);
    box(w * 0.4, 0.16, 0.28, y > 1 ? C.accent : C.carton, lx + 0.16, y + 0.095, lz, root);
  }
  const plate = box(0.4, 0.07, 0.01, C.wall, lx, lh - 0.08, L.max[2] + 0.01, root);
  plate.castShadow = false;
  const doors: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(lx + side * lw / 2, 0, L.max[2] + 0.012);
    root.add(pivot);
    const dw = lw / 2 - 0.01;
    box(dw, lh - 0.16, 0.022, C.lockerDoor, -side * dw / 2, lh / 2 - 0.04, 0, pivot);
    for (let k = 0; k < 3; k++) box(dw * 0.6, 0.012, 0.01, C.locker, -side * dw / 2, lh - 0.32 - k * 0.04, 0.014, pivot);
    box(0.02, 0.12, 0.02, C.metal, -side * (dw - 0.05), lh / 2, 0.02, pivot);
    doors.push(pivot);
  }

  // Le tableau blanc et son auget.
  const B = OBJECTS.board;
  const [bw, bh] = size(B);
  const [bx, by] = centerOf(B);
  box(bw, bh, 0.03, C.metal, bx, by, ROOM.back + 0.015, root);
  const board = paintedPlane(bw - 0.06, bh - 0.06, canvases.board, root);
  board.mesh.position.set(bx, by, ROOM.back + 0.032);
  box(bw * 0.7, 0.03, 0.07, C.metal, bx, B.min[1] - 0.02, ROOM.back + 0.05, root);
  box(0.12, 0.02, 0.02, 0x1f3a6b, bx - 0.25, B.min[1], ROOM.back + 0.06, root);
  box(0.12, 0.02, 0.02, C.accent, bx - 0.08, B.min[1], ROOM.back + 0.06, root);

  // L'affiche du parcours, et ses deux bouts de ruban adhésif.
  const P = OBJECTS.poster;
  const [pw, ph] = size(P);
  const [px, py] = centerOf(P);
  const poster = paintedPlane(pw, ph, canvases.poster, root);
  poster.mesh.position.set(px, py, ROOM.back + 0.012);
  for (const side of [-1, 1]) {
    const tape = box(0.14, 0.045, 0.004, 0xf3e2a9, px + side * (pw / 2 - 0.06), P.max[1] - 0.01, ROOM.back + 0.016, root);
    tape.rotation.z = side * 0.18;
    tape.castShadow = false;
  }

  // La lampe au-dessus du personnage.
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.18, 10, 1, true), mat(0x2f3a4a));
  shade.position.set(0.05, H - 0.38, -0.2);
  root.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe9b0 }));
  bulb.position.set(0.05, H - 0.47, -0.2);
  root.add(bulb);
  box(0.01, 0.3, 0.01, 0x2f3a4a, 0.05, H - 0.15, -0.2, root);

  // Le bureau, l'écran, le clavier, l'enveloppe ; l'étagère au-dessus.
  const [dw2, dh, dd] = size(DESK);
  const [dx, , dz] = centerOf(DESK);
  box(dw2, 0.04, dd, C.wood, dx, dh - 0.02, dz, root);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.05, dh - 0.04, 0.05, C.woodDark, dx + sx * (dw2 / 2 - 0.05), (dh - 0.04) / 2, dz + sz * (dd / 2 - 0.05), root);
  const S = OBJECTS.computer;
  const [sw, sh] = size(S);
  const [sx, sy, sz] = centerOf(S);
  box(sw, sh, 0.035, C.darker, sx, sy, sz, root);
  const screen = paintedPlane(sw - 0.04, sh - 0.04, canvases.screen, root);
  screen.mesh.position.set(sx, sy, sz + 0.019);
  box(0.05, sy - sh / 2 - dh, 0.04, C.darker, sx, (dh + sy - sh / 2) / 2, sz - 0.01, root);
  box(0.22, 0.012, 0.14, C.darker, sx, dh + 0.006, sz, root);
  box(0.42, 0.015, 0.13, C.dark, sx + 0.04, dh + 0.008, sz + 0.24, root);
  const E = OBJECTS.envelope;
  const [ex, , ez] = centerOf(E);
  const env = box(E.max[0] - E.min[0], 0.012, E.max[2] - E.min[2], 0xfffdf8, ex, dh + 0.006, ez, root);
  env.rotation.y = 0.25;
  const newsDot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), new THREE.MeshBasicMaterial({ color: C.accent }));
  newsDot.position.set(E.max[0] - 0.02, dh + 0.04, E.min[2] + 0.02);
  root.add(newsDot);
  box(0.85, 0.035, 0.25, C.wood, dx, 1.62, ROOM.back + 0.13, root);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(C.accent));
  helmet.position.set(dx - 0.2, 1.64, ROOM.back + 0.13);
  helmet.scale.set(1, 0.8, 1.25);
  helmet.castShadow = true;
  root.add(helmet);
  const bottle = cylinder(0.035, 0.2, C.bottle, root);
  bottle.position.set(dx + 0.22, 1.74, ROOM.back + 0.13);

  // La porte du garage, dans le mur de droite : des lames, une rangée de hublots ; dehors, une lumière de jour.
  const D = OBJECTS.door;
  const doorW = D.max[2] - D.min[2];
  const doorH = D.max[1];
  const doorZ = (D.max[2] + D.min[2]) / 2;
  const outsideGlow = new THREE.Mesh(new THREE.PlaneGeometry(doorW, doorH), new THREE.MeshBasicMaterial({ color: 0xfff1c9 }));
  outsideGlow.rotation.y = -Math.PI / 2;
  outsideGlow.position.set(W + 0.03, doorH / 2, doorZ);
  root.add(outsideGlow);
  const garageDoor = new THREE.Group();
  garageDoor.position.set(W - 0.03, 0, doorZ);
  root.add(garageDoor);
  for (let k = 0; k < 5; k++) {
    const slat = box(0.04, doorH / 5 - 0.012, doorW, C.door, 0, (k + 0.5) * (doorH / 5), 0, garageDoor);
    slat.receiveShadow = true;
    if (k === 3) for (let w = 0; w < 4; w++) box(0.045, doorH / 5 - 0.12, doorW / 5, C.glass, 0, (k + 0.5) * (doorH / 5), -doorW / 2 + (w + 0.75) * (doorW / 4.4), garageDoor);
  }
  box(0.06, 0.06, doorW + 0.12, C.woodDark, -0.01, doorH + 0.03, 0, root).position.set(W - 0.03, doorH + 0.03, doorZ);

  // Le tapis de sol sous le vélo, le home trainer (le vélo s'y pose : roue arrière sur l'axe du trainer).
  const K = OBJECTS.bike;
  const [kw, , kd] = size(K);
  const [kx, , kz] = centerOf(K);
  box(kw, 0.012, kd, C.mat, kx, 0.006, kz, root);
  const trainer = new THREE.Group();
  const bikeAt = new THREE.Vector3(K.min[0] + 0.42, 0, kz);
  trainer.position.copy(bikeAt);
  root.add(trainer);
  box(0.36, 0.3, 0.16, C.dark, 0, 0.33, 0, trainer);
  const fly = cylinder(0.2, 0.06, 0x3b4452, trainer, 18);
  fly.rotation.x = Math.PI / 2;
  fly.position.set(0, 0.35, 0.1);
  const hub = cylinder(0.05, 0.08, C.accent, trainer, 12);
  hub.rotation.x = Math.PI / 2;
  hub.position.set(0, 0.35, 0.11);
  for (const s of [-1, 1]) {
    const leg = box(0.55, 0.04, 0.05, C.dark, 0, 0.03, s * 0.22, trainer);
    leg.rotation.y = s * 0.25;
  }
  box(0.04, 0.3, 0.04, C.dark, 0, 0.18, 0, trainer);
  // Cale de la roue avant.
  box(0.3, 0.07, 0.14, C.dark, 0.98, 0.035, 0, trainer);
  const ghostTrainer = ghost(K, root);

  // Le tapis de course, dans la longueur ; console côté gauche (on y court vers −x).
  const T = OBJECTS.treadmill;
  const [tw, , td] = size(T);
  const [tx, , tz] = centerOf(T);
  const treadmill = new THREE.Group();
  root.add(treadmill);
  box(tw, 0.12, td, C.dark, tx, 0.08, tz, treadmill);
  box(tw - 0.1, 0.02, td - 0.16, 0x4e5868, tx, 0.15, tz, treadmill);
  for (const s of [-1, 1]) {
    const post = box(0.05, 1.05, 0.05, 0x3b4452, T.min[0] + 0.12, 0.62, tz + s * (td / 2 - 0.04), treadmill);
    post.rotation.z = -0.12;
    box(0.5, 0.035, 0.035, 0x3b4452, T.min[0] + 0.38, 1.0, tz + s * (td / 2 - 0.04), treadmill);
  }
  const consoleBox = box(0.2, 0.06, td - 0.04, C.dark, T.min[0] + 0.16, 1.16, tz, treadmill);
  consoleBox.rotation.z = 0.5;
  const lcd = box(0.12, 0.004, td * 0.5, 0x7fc4e8, T.min[0] + 0.17, 1.195, tz, treadmill);
  lcd.rotation.z = 0.5;
  lcd.castShadow = false;
  const ghostTreadmill = ghost(T, root);

  return {
    root,
    lockerDoors: doors as [THREE.Object3D, THREE.Object3D],
    board,
    poster,
    screen,
    trainer,
    treadmill,
    ghostTrainer,
    ghostTreadmill,
    newsDot,
    garageDoor,
    outsideGlow,
    bikeAt,
  };
}
