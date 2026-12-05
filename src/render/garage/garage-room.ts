import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { centerOf, DESK, OBJECTS, ROOM, type Box } from '../../domain/garage/layout';
import { mergeStatic } from '../core/merge-static';
import { buildTrainer } from './garage-trainer';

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

/** Une matière par couleur, le temps de construire la pièce : rien ne survit à la scène. */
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
  const dashes: THREE.BufferGeometry[] = [];
  const edge = (len: number, horizontal: boolean, at: number) => {
    for (let t = -len / 2 + dash / 2; t < len / 2; t += dash + gap) {
      const s = new THREE.PlaneGeometry(horizontal ? dash : 0.025, horizontal ? 0.025 : dash).rotateX(-Math.PI / 2);
      dashes.push(s.translate(horizontal ? cx + t : cx + at, 0.004, horizontal ? cz + at : cz + t));
    }
  };
  edge(w, true, -d / 2);
  edge(w, true, d / 2);
  edge(d, false, -w / 2);
  edge(d, false, w / 2);
  g.add(new THREE.Mesh(mergeGeometries(dashes)!, m));
  for (const s of dashes) s.dispose();
  parent.add(g);
  return g;
}

export interface GarageRoom {
  root: THREE.Group;
  /** Portes du placard : pivots à tourner autour de y (0 fermées). */
  lockerDoors: [THREE.Object3D, THREE.Object3D];
  /** Le dessin du tableau, posé sur son fond blanc : on le découvre de gauche à droite (`revealBoard`). */
  board: { mesh: THREE.Mesh; texture: THREE.CanvasTexture };
  /** Découvre le dessin du tableau : 0 rien, 1 tout. Sans repeindre : renvoyer la texture au GPU coûtait 20 ms par image. */
  revealBoard(reveal: number): void;
  poster: { mesh: THREE.Mesh; texture: THREE.CanvasTexture };
  screen: { mesh: THREE.Mesh; texture: THREE.CanvasTexture };
  /** Le home trainer seul (le vélo s'y pose), le tapis, et leurs places vides en tirets. */
  trainer: THREE.Group;
  treadmill: THREE.Group;
  ghostTrainer: THREE.Group;
  ghostTreadmill: THREE.Group;
  /** Le point rouge sur l'enveloppe : des nouveautés attendent. */
  newsDot: THREE.Mesh;
  /** La porte du garage : 0 fermée, 1 levée. */
  setDoor(open: number): void;
  /** Où poser le vélo : l'axe arrière du trainer, et le cap du vélo (roue avant vers +x). */
  bikeAt: THREE.Vector3;
}

export function buildGarageRoom(canvases: { board: HTMLCanvasElement; blankBoard: HTMLCanvasElement; poster: HTMLCanvasElement; screen: HTMLCanvasElement }): GarageRoom {
  const root = new THREE.Group();
  const W = ROOM.halfWidth;
  const H = ROOM.height;

  // La coque (sol, murs) : les plus grandes surfaces, dessinées après les meubles qui les cachent en partie. Sans ce
  // rang, une fois la pièce réunie en peu de maillages, leurs pixels étaient coloriés puis recoloriés (7 ms sur Intel).
  const shell = new THREE.Group();
  shell.renderOrder = 1;
  root.add(shell);

  // La pièce : sol (prolongé dehors, vers la caméra), mur du fond, murs de côté, plinthe.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(2 * W, ROOM.front - ROOM.back), mat(C.floor));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, (ROOM.front + ROOM.back) / 2);
  floor.receiveShadow = true;
  shell.add(floor);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(4 * W, 8), mat(C.outside));
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, -0.002, ROOM.front + 4);
  apron.receiveShadow = true;
  shell.add(apron);
  // Le mur du fond, percé de la porte du garage : à sa gauche, à sa droite, au-dessus.
  const D = OBJECTS.door;
  const doorW = D.max[0] - D.min[0];
  const doorH = D.max[1];
  const doorX = (D.max[0] + D.min[0]) / 2;
  const spans = [[-W, D.min[0]], [D.max[0], W]] as const;
  for (const [x0, x1, y0, y1] of [[-W, D.min[0], 0, doorH], [D.max[0], W, 0, doorH], [-W, W, doorH, H]] as const) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0), mat(C.wall));
    wall.position.set((x0 + x1) / 2, (y0 + y1) / 2, ROOM.back);
    wall.receiveShadow = true;
    shell.add(wall);
  }
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.front - ROOM.back, H), mat(C.sideWall));
    wall.rotation.y = -side * Math.PI / 2;
    wall.position.set(side * W, H / 2, (ROOM.front + ROOM.back) / 2);
    wall.receiveShadow = true;
    shell.add(wall);
    box(0.04, 0.12, ROOM.front - ROOM.back, C.skirting, side * (W - 0.02), 0.06, (ROOM.front + ROOM.back) / 2, root);
    // Le chant du mur, côté rue : la maquette de maison coupée.
    box(0.12, H, 0.12, C.woodDark, side * (W + 0.06), H / 2, ROOM.front, root);
  }
  // Plinthe et lattes du mur du fond, interrompues par la porte.
  for (const [x0, x1] of spans) box(x1 - x0, 0.12, 0.04, C.skirting, (x0 + x1) / 2, 0.06, ROOM.back + 0.02, root);
  for (let y = 0.6; y < H; y += 0.6)
    for (const [x0, x1] of y < doorH ? spans : [[-W, W] as const]) box(x1 - x0, 0.012, 0.01, 0xe4d1b0, (x0 + x1) / 2, y, ROOM.back + 0.006, root);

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
  const blank = paintedPlane(bw - 0.06, bh - 0.06, canvases.blankBoard, root);
  blank.mesh.position.set(bx, by, ROOM.back + 0.032);
  const board = paintedPlane(bw - 0.06, bh - 0.06, canvases.board, root);
  board.mesh.position.set(bx, by, ROOM.back + 0.033);
  const revealBoard = (reveal: number) => {
    const k = Math.max(0, Math.min(1, reveal));
    board.mesh.visible = k > 0;
    board.mesh.scale.x = k || 1;
    board.mesh.position.x = bx - ((bw - 0.06) * (1 - (k || 1))) / 2;
    board.texture.repeat.x = k || 1;
  };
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
  shade.position.set(-0.25, H - 0.38, -0.5);
  root.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe9b0 }));
  bulb.position.set(-0.25, H - 0.47, -0.5);
  root.add(bulb);
  box(0.01, 0.3, 0.01, 0x2f3a4a, -0.25, H - 0.15, -0.5, root);

  // Le bureau, l'écran, le clavier, l'enveloppe.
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
  box(0.36, 0.015, 0.12, C.dark, sx + 0.12, dh + 0.008, sz + 0.22, root);
  const E = OBJECTS.envelope;
  const [ex, , ez] = centerOf(E);
  const env = box(E.max[0] - E.min[0], 0.012, E.max[2] - E.min[2], 0xfffdf8, ex, dh + 0.006, ez, root);
  env.rotation.y = 0.25;
  const newsDot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), new THREE.MeshBasicMaterial({ color: C.accent }));
  newsDot.position.set(E.max[0] - 0.02, dh + 0.04, E.min[2] + 0.02);
  root.add(newsDot);
  // Le casque et le bidon, rangés sur le placard.
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(C.accent));
  helmet.position.set(lx - 0.14, lh, lz);
  helmet.scale.set(1.25, 0.8, 1);
  helmet.castShadow = true;
  root.add(helmet);
  const bottle = cylinder(0.035, 0.2, C.bottle, root);
  bottle.position.set(lx + 0.22, lh + 0.1, lz);

  // La porte du garage : des lames, une rangée de hublots, son cadre. Elle s'enroule en haut.
  const slatH = doorH / 5;
  const slats: THREE.Group[] = [];
  for (let k = 0; k < 5; k++) {
    const slat = new THREE.Group();
    slat.position.set(doorX, (k + 0.5) * slatH, ROOM.back + 0.022);
    box(doorW, slatH - 0.012, 0.035, C.door, 0, 0, 0, slat).castShadow = false;
    if (k === 3) for (let w = 0; w < 4; w++) box(doorW / 6, slatH - 0.14, 0.04, C.glass, -doorW / 2 + (w + 0.5) * (doorW / 4), 0, 0, slat);
    root.add(slat);
    slats.push(slat);
  }
  for (const x of [D.min[0], D.max[0]]) box(0.07, doorH, 0.07, C.woodDark, x, doorH / 2, ROOM.back + 0.03, root);
  box(doorW + 0.14, 0.09, 0.09, C.woodDark, doorX, doorH + 0.03, ROOM.back + 0.045, root);
  const setDoor = (open: number) => {
    slats.forEach((slat, k) => {
      slat.position.y = (k + 0.5) * slatH + open * (doorH - slatH * 0.8);
      slat.visible = slat.position.y < doorH;
    });
  };

  // Le tapis de sol sous le vélo, le home trainer (le vélo s'y pose : roue arrière sur l'axe du trainer).
  const K = OBJECTS.bike;
  const [kw, , kd] = size(K);
  const [kx, , kz] = centerOf(K);
  box(kw, 0.012, kd, C.mat, kx, 0.006, kz, root);
  const trainer = buildTrainer();
  const bikeAt = new THREE.Vector3(K.min[0] + 0.42, 0, kz);
  trainer.position.copy(bikeAt);
  root.add(trainer);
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

  // Ce qui ne bouge pas seul se dessine d'un bloc ; ce qui bouge ou se cache, d'un bloc par pièce mobile.
  for (const part of [...doors, ...slats, treadmill, shell]) mergeStatic(part);
  mergeStatic(root, [shell, ...doors, ...slats, trainer, treadmill, ghostTrainer, ghostTreadmill, newsDot]);

  materials.clear();

  return {
    root,
    lockerDoors: doors as [THREE.Object3D, THREE.Object3D],
    board,
    revealBoard,
    poster,
    screen,
    trainer,
    treadmill,
    ghostTrainer,
    ghostTreadmill,
    newsDot,
    setDoor,
    bikeAt,
  };
}
