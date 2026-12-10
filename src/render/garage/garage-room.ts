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
  wall: 0xf2e4c6,
  wallJoint: 0xe4d1ac,
  sideWall: 0xe3d0aa,
  sideJoint: 0xd3bd93,
  floor: 0xcdbb9c,
  floorJoint: 0xbfab8a,
  outside: 0xb9aa8c,
  wood: 0xa0805a,
  woodDark: 0x7d6143,
  steel: 0x2f3a4a,
  frame: 0x3f4a5a,
  curtain: 0xd9531e,
  curtainRib: 0xc2410c,
  locker: 0x2f7396,
  lockerDoor: 0x3a82a6,
  lockerIn: 0x2f3a4a,
  carton: 0xd9b98a,
  metal: 0x9aa3ae,
  dark: 0x2f3640,
  darker: 0x1e2430,
  mat: 0x3a4150,
  accent: 0xc2410c,
  towel: 0xe8641c,
  bottle: 0x3b82c4,
  pot: 0xb4531f,
  leaf: 0x5e9a48,
};

/** Parpaings peints : hauteur d'un rang, longueur d'un bloc, épaisseur du joint, en m. */
const COURSE = 0.25;
const BLOCK = 0.5;
const JOINT = 0.008;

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

/** Un plan posé (mur, sol, joint) : il reçoit l'ombre et n'en projette pas. */
function flatPlane(w: number, h: number, color: number, parent: THREE.Object3D): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat(color));
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Les joints d'un pan de mur de `u0` à `u1` et de `v0` à `v1`, rangs décalés ; `add` pose chaque joint. */
function joints(u0: number, u1: number, v0: number, v1: number, add: (w: number, h: number, u: number, v: number) => void): void {
  for (let row = Math.floor(v0 / COURSE); row * COURSE < v1 - 0.02; row++) {
    const y0 = Math.max(v0, row * COURSE);
    const y1 = Math.min(v1, (row + 1) * COURSE);
    if (y1 - y0 < 0.02) continue;
    if (row * COURSE > v0 + 0.02) add(u1 - u0, JOINT, (u0 + u1) / 2, row * COURSE);
    for (let u = u0 + (row % 2 ? BLOCK / 2 : BLOCK); u < u1 - 0.02; u += BLOCK) add(JOINT, y1 - y0, u, (y0 + y1) / 2);
  }
}

/** La verrière : ceinture d'acier sur les trois murs, montants et traverses, une vitre et ses reflets. */
function buildRoof(): THREE.Group {
  const roof = new THREE.Group();
  const W = ROOM.halfWidth;
  const H = ROOM.height;
  const depth = ROOM.front - ROOM.back;
  const mid = (ROOM.front + ROOM.back) / 2;
  const bar = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = box(w, h, d, C.steel, x, y, z, roof);
    m.castShadow = m.receiveShadow = false; // sinon la verrière rayait toute la pièce d'ombres
  };
  bar(2 * W, 0.1, 0.1, 0, H, ROOM.back + 0.05);
  for (const side of [-1, 1]) bar(0.1, 0.1, depth, side * (W - 0.05), H, mid);
  for (let x = -W + 0.75; x < W - 0.1; x += 0.75) bar(0.05, 0.07, depth, x, H + 0.01, mid);
  for (const z of [-1.2, -0.4, 0.4, 1.2]) bar(2 * W, 0.05, 0.05, 0, H, z);

  // La vitre et ses reflets en un seul maillage : la transparence de chacun est portée par ses sommets.
  const pane = (w: number, d: number, x: number, z: number, y: number, color: number, alpha: number, skew = 0) => {
    const g = new THREE.PlaneGeometry(w, d).rotateX(Math.PI / 2).rotateY(skew).translate(x, y, z);
    const c = new THREE.Color(color);
    const count = g.getAttribute('position').count;
    const colors = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) colors.set([c.r, c.g, c.b, alpha], i * 4);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 4));
    return g;
  };
  const parts = [pane(2 * W, depth, 0, mid, H + 0.05, 0xcdeeff, 0.22)];
  for (const [x, z] of [[-2.3, -0.9], [-0.7, -1.5], [0.9, -0.2], [2.4, -1.1]] as const) parts.push(pane(0.09, 0.8, x, z, H + 0.045, 0xffffff, 0.4, 0.5));
  const glass = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  for (const g of parts) g.dispose();
  roof.add(glass);
  return roof;
}

/** Une tache ronde et floue, calculée en mémoire : les ombres de contact, sans canevas ni image. */
function blurTexture(): THREE.DataTexture {
  const n = 32;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const k = Math.max(0, 1 - Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2));
      data.set([0, 0, 0, Math.round(255 * k * k * (3 - 2 * k))], (y * n + x) * 4);
    }
  const t = new THREE.DataTexture(data, n, n);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Les ombres douces sous les objets posés au sol, d'un seul maillage. */
function contactShadows(spots: readonly (readonly [x: number, z: number, w: number, d: number])[], parent: THREE.Object3D): void {
  const parts = spots.map(([x, z, w, d]) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, 0.003, z));
  const m = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshBasicMaterial({ map: blurTexture(), transparent: true, opacity: 0.4, depthWrite: false }));
  for (const g of parts) g.dispose();
  parent.add(m);
}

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
  /** La verrière, posée sur les trois murs. */
  roof: THREE.Group;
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

  // La pièce : sol (prolongé dehors, vers la caméra), murs peints et leurs joints, plinthe.
  const depth = ROOM.front - ROOM.back;
  const midZ = (ROOM.front + ROOM.back) / 2;
  const ground = (w: number, d: number, color: number, x: number, y: number, z: number) => flatPlane(w, d, color, shell).rotateX(-Math.PI / 2).position.set(x, y, z);
  ground(2 * W, depth, C.floor, 0, 0, midZ);
  ground(4 * W, 8, C.outside, 0, -0.002, ROOM.front + 4);
  for (const x of [-1.5, 0, 1.5]) ground(0.012, depth, C.floorJoint, x, 0.001, midZ);
  for (const z of [-0.6, 0.8]) ground(2 * W, 0.012, C.floorJoint, 0, 0.001, z);
  // Le mur du fond, percé de la porte du garage : à sa gauche, à sa droite, au-dessus.
  const D = OBJECTS.door;
  const doorW = D.max[0] - D.min[0];
  const doorH = D.max[1];
  const doorX = (D.max[0] + D.min[0]) / 2;
  const spans = [[-W, D.min[0]], [D.max[0], W]] as const;
  for (const [x0, x1, y0, y1] of [[-W, D.min[0], 0, doorH], [D.max[0], W, 0, doorH], [-W, W, doorH, H]] as const) {
    flatPlane(x1 - x0, y1 - y0, C.wall, shell).position.set((x0 + x1) / 2, (y0 + y1) / 2, ROOM.back);
    joints(x0, x1, y0, y1, (w, h, x, y) => flatPlane(w, h, C.wallJoint, shell).position.set(x, y, ROOM.back + 0.003));
  }
  for (const side of [-1, 1]) {
    const turn = (-side * Math.PI) / 2;
    const wall = flatPlane(depth, H, C.sideWall, shell);
    wall.rotation.y = turn;
    wall.position.set(side * W, H / 2, midZ);
    joints(ROOM.back, ROOM.front, 0, H, (w, h, z, y) => {
      const j = flatPlane(w, h, C.sideJoint, shell);
      j.rotation.y = turn;
      j.position.set(side * (W - 0.003), y, z);
    });
    box(0.04, 0.14, depth, C.accent, side * (W - 0.02), 0.07, midZ, root);
  }
  for (const [x0, x1] of spans) box(x1 - x0, 0.14, 0.04, C.accent, (x0 + x1) / 2, 0.07, ROOM.back + 0.02, root);
  const roof = buildRoof();
  root.add(roof);

  // Le soleil qui entre par la porte : une nappe claire au sol, un peu en biais.
  const sunShape = new THREE.Shape([new THREE.Vector2(D.min[0], -ROOM.back), new THREE.Vector2(D.max[0] - 0.1, -ROOM.back), new THREE.Vector2(2.1, -ROOM.front), new THREE.Vector2(-0.55, -ROOM.front)]);
  const sunPatch = new THREE.Mesh(new THREE.ShapeGeometry(sunShape).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff0c4, transparent: true, opacity: 0.16, depthWrite: false }));
  sunPatch.position.y = 0.002;
  root.add(sunPatch);

  // Le placard du matériel, adossé au mur de gauche : construit de face, puis tourné vers la pièce.
  const L = OBJECTS.locker;
  const [ld, lh, lw] = size(L);
  const [lx, , lz] = centerOf(L);
  const locker = new THREE.Group();
  locker.position.set(lx, 0, lz);
  locker.rotation.y = Math.PI / 2;
  root.add(locker);
  box(lw, lh, ld, C.locker, 0, lh / 2, 0, locker);
  box(lw - 0.06, lh - 0.12, 0.02, C.lockerIn, 0, lh / 2, ld / 2 + 0.002, locker);
  for (const [y, w] of [[0.55, 0.5], [1.05, 0.62], [1.5, 0.4]] as const) {
    box(lw - 0.08, 0.025, ld - 0.1, C.wood, 0, y, 0.02, locker);
    box(w * 0.5, 0.22, 0.3, C.carton, -0.12, y + 0.125, 0, locker);
    box(w * 0.4, 0.16, 0.28, y > 1 ? C.accent : C.carton, 0.16, y + 0.095, 0, locker);
  }
  const doors: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set((side * lw) / 2, 0, ld / 2 + 0.012);
    locker.add(pivot);
    const dw = lw / 2 - 0.01;
    box(dw, lh - 0.16, 0.022, C.lockerDoor, (-side * dw) / 2, lh / 2 - 0.04, 0, pivot);
    for (let k = 0; k < 3; k++) box(dw * 0.6, 0.012, 0.01, C.locker, (-side * dw) / 2, lh - 0.32 - k * 0.04, 0.014, pivot);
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

  // La lampe suspendue à la verrière, au-dessus de l'affiche (la lumière de la vue la suit).
  const [lampX, lampZ] = [centerOf(P)[0], -1.4];
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.16, 10, 1, true), mat(C.steel));
  shade.position.set(lampX, H - 0.2, lampZ);
  root.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe9b0 }));
  bulb.position.set(lampX, H - 0.28, lampZ);
  root.add(bulb);
  box(0.01, 0.14, 0.01, C.steel, lampX, H - 0.07, lampZ, root);

  // Le banc et sa serviette, devant l'affiche ; la petite plante au pied du tableau.
  const [bx0, bz0] = [-1.42, -0.25];
  box(1.2, 0.06, 0.36, C.wood, bx0, 0.46, bz0, root);
  box(1.1, 0.03, 0.3, C.wood, bx0, 0.17, bz0, root);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.06, 0.43, 0.06, C.woodDark, bx0 + sx * 0.52, 0.215, bz0 + sz * 0.13, root);
  box(0.46, 0.09, 0.28, C.towel, bx0 - 0.26, 0.535, bz0, root);
  cylinder(0.045, 0.22, C.bottle, root).position.set(bx0 + 0.36, 0.6, bz0);
  const [plantX, plantZ] = [-0.55, -1.76];
  cylinder(0.11, 0.2, C.pot, root, 8).position.set(plantX, 0.1, plantZ);
  for (const [dx3, y, r] of [[0, 0.32, 0.13], [-0.07, 0.43, 0.09], [0.07, 0.47, 0.08]] as const) {
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), mat(C.leaf));
    leaf.position.set(plantX + dx3, y, plantZ);
    leaf.castShadow = leaf.receiveShadow = true;
    root.add(leaf);
  }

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
  helmet.position.set(lx, lh, lz + 0.12);
  helmet.scale.set(1, 0.8, 1.25);
  helmet.castShadow = true;
  root.add(helmet);
  cylinder(0.035, 0.2, C.bottle, root).position.set(lx + 0.1, lh + 0.1, lz - 0.22);

  // La porte du garage : un rideau à cinq lames, son rouleau, son encadrement d'acier. Il s'enroule en haut.
  const slatH = doorH / 5;
  const slats: THREE.Group[] = [];
  for (let k = 0; k < 5; k++) {
    const slat = new THREE.Group();
    slat.position.set(doorX, (k + 0.5) * slatH, ROOM.back + 0.022);
    box(doorW, slatH - 0.012, 0.035, C.curtain, 0, 0, 0, slat).castShadow = false;
    box(doorW, 0.03, 0.045, C.curtainRib, 0, -slatH / 2 + 0.03, 0, slat).castShadow = false;
    root.add(slat);
    slats.push(slat);
  }
  const roll = cylinder(0.1, doorW, C.curtain, root, 10);
  roll.rotation.z = Math.PI / 2;
  roll.position.set(doorX, doorH - 0.1, ROOM.back + 0.07);
  for (const x of [D.min[0], D.max[0]]) box(0.08, doorH, 0.08, C.frame, x, doorH / 2, ROOM.back + 0.04, root);
  box(doorW + 0.18, 0.11, 0.12, C.frame, doorX, doorH + 0.05, ROOM.back + 0.06, root);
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

  contactShadows(
    [
      [lx + 0.05, lz, 0.9, 1],
      [bx0, bz0, 1.6, 0.7],
      [kx, kz, kw + 0.3, 0.55],
      [plantX, plantZ, 0.45, 0.4],
      [centerOf(DESK)[0], centerOf(DESK)[2], 1.1, 0.9],
    ],
    root,
  );

  // Ce qui ne bouge pas seul se dessine d'un bloc ; ce qui bouge ou se cache, d'un bloc par pièce mobile.
  for (const part of [...doors, ...slats, treadmill, shell, roof]) mergeStatic(part);
  mergeStatic(root, [shell, roof, ...doors, ...slats, trainer, treadmill, ghostTrainer, ghostTreadmill, newsDot]);

  materials.clear();

  return {
    root,
    roof,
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
