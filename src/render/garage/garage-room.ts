import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BENCH, centerOf, DESK, OBJECTS, ROOM, type Box } from '../../domain/garage/layout';
import { placeBoxes, placeFaces, SHOWCASE_COLS, SHOWCASE_FRAME, type Showcase } from '../../domain/garage/showcase';
import { mergeStatic } from '../core/merge-static';
import { tint, veilMaterial } from './garage-veil';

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
  lockerIn: 0x24506a,
  lockerTrim: 0x245a76,
  carton: 0xd9b98a,
  metal: 0x9aa3ae,
  dark: 0x2f3640,
  darker: 0x1e2430,
  mat: 0x9a6a38,
  accent: 0xc2410c,
  towel: 0xe8641c,
  bottle: 0x3b82c4,
  pot: 0xb4531f,
  gold: 0xf2a71b,
  silver: 0xb9c2cc,
  bronze: 0xd17a2f,
  ribbonBlue: 0x2f6fb0,
  leaf: 0x5e9a48,
};

/** Dessus du paillasson des chaussures, en m. */
export const MAT_TOP = 0.015;

/** Pastilles : connecté, à brancher. */
const ON = 0x2fa36b;
const OFF = 0x9aa3ae;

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
  const pane = (w: number, d: number, x: number, z: number, y: number, color: number, alpha: number, skew = 0) =>
    tint(new THREE.PlaneGeometry(w, d).rotateX(Math.PI / 2).rotateY(skew).translate(x, y, z), color, alpha);
  const parts = [pane(2 * W, depth, 0, mid, H + 0.05, 0xcdeeff, 0.22)];
  for (const [x, z] of [[-2.3, -0.9], [-0.7, -1.5], [0.9, -0.2], [2.4, -1.1]] as const) parts.push(pane(0.09, 0.8, x, z, H + 0.045, 0xffffff, 0.4, 0.5));
  const glass = new THREE.Mesh(mergeGeometries(parts)!, veilMaterial());
  for (const g of parts) g.dispose();
  roof.add(glass);
  return roof;
}

/** La caisse de la vitrine des défis (docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md), au mur au-dessus du
 * tableau : bois et fond bleu de la penderie. Fusionnée avec la pièce ; le verre, la lumière et les places viennent à part. */
export function showcaseCase(): THREE.Group {
  const g = new THREE.Group();
  const { min, max } = OBJECTS.showcase;
  const [cx, cy, cz] = centerOf(OBJECTS.showcase);
  const [w, h, d] = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const t = SHOWCASE_FRAME;
  box(w, t, d, C.wood, cx, min[1] + t / 2, cz, g);
  box(w, t, d, C.wood, cx, max[1] - t / 2, cz, g);
  for (const sx of [-1, 1]) box(t, h - 2 * t, d, C.wood, cx + sx * (w / 2 - t / 2), cy, cz, g);
  box(w - 2 * t, h - 2 * t, 0.012, C.lockerDoor, cx, cy, min[2] + 0.006, g);
  return g;
}

const SHOWCASE_DIM = new THREE.Color(0x6b5a3a);
const SHOWCASE_LIT = new THREE.Color(0xffe2a0);

/** Un « ? » en volume, haut de `s` : un arc, sa tige et son point. */
function questionMark(s: number, m: THREE.Material, parent: THREE.Object3D): void {
  const arc = new THREE.Mesh(new THREE.TorusGeometry(s * 0.22, s * 0.07, 3, 8, Math.PI * 1.4), m);
  arc.rotation.z = -Math.PI * 0.2;
  arc.position.y = s * 0.68;
  parent.add(arc);
  const stem = new THREE.Mesh(new THREE.BoxGeometry(s * 0.13, s * 0.22, s * 0.1), m);
  stem.position.y = s * 0.36;
  parent.add(stem);
  const dot = new THREE.Mesh(new THREE.BoxGeometry(s * 0.14, s * 0.14, s * 0.1), m);
  dot.position.y = s * 0.12;
  parent.add(dot);
}

/** Les objets des places de `s`, chacun debout au fond de sa place ; et les tablettes de verre entre les rangées. */
function placesOf(s: Showcase): { places: THREE.Group; shelves: THREE.Mesh | undefined } {
  // Une lueur chaude commune : réunis en un maillage, l'or, l'argent et le bronze gardent une seule émission.
  const shiny = (color: number) => new THREE.MeshStandardMaterial({ color, emissive: 0x2a1c08, roughness: 0.35, metalness: 0.25, flatShading: true });
  const M = {
    gold: shiny(0xf2b21b),
    silver: shiny(0xdfe6ee),
    bronze: shiny(0xe08a3a),
    base: mat(C.darker),
    ribbon: mat(C.ribbonBlue),
    veil: mat(0x9aa1ad),
    mark: new THREE.MeshStandardMaterial({ color: 0xf2c14e, emissive: 0x5a4210, roughness: 0.6, flatShading: true }),
  };
  const places = new THREE.Group();
  const boxes = placeBoxes(s.total);
  s.places.forEach((p, i) => {
    const b = boxes[i]!;
    const [x, , z] = centerOf(b);
    // Plus hautes que larges (une coupe, une médaille au ruban) : elles remplissent leur place sans toucher la tablette du dessus.
    const size = Math.min((b.max[0] - b.min[0]) * 0.9, ((b.max[1] - b.min[1]) * 0.85) / 1.5);
    const item = new THREE.Group();
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, px: number, py: number, pz = 0) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(px, py, pz);
      item.add(mesh);
      return mesh;
    };
    if (p.kind === 'gold' || p.kind === 'silver') {
      const m = p.kind === 'gold' ? M.gold : M.silver;
      const h = p.kind === 'gold' ? size * 1.5 : size * 1.3;
      add(new THREE.BoxGeometry(size * 0.45, h * 0.1, size * 0.3), M.base, 0, h * 0.05);
      add(new THREE.CylinderGeometry(size * 0.05, size * 0.08, h * 0.3, 6), m, 0, h * 0.25);
      add(new THREE.CylinderGeometry(size * 0.26, size * 0.1, h * 0.42, 8), m, 0, h * 0.61);
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(size * 0.05, h * 0.22, size * 0.04), m, sx * size * 0.29, h * 0.62);
    } else if (p.kind === 'medal') {
      add(new THREE.BoxGeometry(size * 0.4, size * 0.06, size * 0.25), M.base, 0, size * 0.03);
      add(new THREE.BoxGeometry(size * 0.18, size * 0.7, size * 0.02), M.ribbon, 0, size * 0.9, -size * 0.05);
      add(new THREE.CylinderGeometry(size * 0.26, size * 0.26, size * 0.06, 10), M.bronze, 0, size * 0.4).rotation.x = Math.PI / 2;
    } else {
      add(new THREE.IcosahedronGeometry(size * 0.36, 0), M.veil, 0, size * 0.6).scale.set(1, 1.5, 0.8);
      const mark = new THREE.Group();
      questionMark(size * 0.5, M.mark, mark);
      mark.position.set(0, size * 0.32, size * 0.32);
      item.add(mark);
    }
    item.position.set(x, b.min[1], z);
    places.add(item);
  });
  mergeStatic(places);
  // Les tablettes de verre, sous chaque rangée sauf la plus basse.
  const { min, max } = OBJECTS.showcase;
  const rows = Math.ceil(s.total / SHOWCASE_COLS);
  const t = SHOWCASE_FRAME;
  const parts = Array.from({ length: Math.max(0, rows - 1) }, (_, r) => {
    const y = boxes[(r + 1) * SHOWCASE_COLS]!.max[1] + 0.006;
    return glass(new THREE.PlaneGeometry(max[0] - min[0] - 2 * t, max[2] - min[2] - 0.03).rotateX(-Math.PI / 2).translate((min[0] + max[0]) / 2, y, (min[2] + max[2]) / 2 + 0.005));
  });
  const shelves = parts.length ? new THREE.Mesh(mergeGeometries(parts)!, veilMaterial()) : undefined;
  for (const g of parts) g.dispose();
  return { places, shelves };
}

/** Le verre de la vitrine : à peine teinté. Un voile comme les autres du garage, pour partager leur programme. */
const GLASS = 0xd8eef7;
const glass = <G extends THREE.BufferGeometry>(g: G) => tint(g, GLASS, 0.12);

/** Les ombres douces sous les objets posés au sol, d'un seul maillage : noires au centre, effacées au bord. */
function contactShadows(spots: readonly (readonly [x: number, z: number, w: number, d: number])[], parent: THREE.Object3D): THREE.Mesh {
  const parts = spots.map(([x, z, w, d]) => {
    const disc = new THREE.RingGeometry(0, 0.5, 20, 4);
    const at = disc.getAttribute('position');
    const alpha = (i: number) => {
      const k = Math.max(0, 1 - Math.hypot(at.getX(i), at.getY(i)) / 0.5);
      return 0.4 * k * k * (3 - 2 * k);
    };
    return tint(disc, 0x000000, alpha).scale(w, d, 1).rotateX(-Math.PI / 2).translate(x, 0.003, z);
  });
  const m = new THREE.Mesh(mergeGeometries(parts)!, veilMaterial());
  for (const g of parts) g.dispose();
  parent.add(m);
  return m;
}

/** Le ciel du garage : le fond de la scène, et le pan qui le remplace porte ouverte sur le monde. */
export const SKY = 0x8cc8ef;

/** Cintres de la penderie. */
export const RACK_SIZE = 4;
/** Ouverture des portes de la penderie au repos (radians) : la gauche grande ouverte sur son miroir, la droite entrouverte. */
export const WARDROBE_REST = [2.75, 0.3] as const;

export interface GarageRoom {
  root: THREE.Group;
  /** La verrière, posée sur les trois murs. */
  roof: THREE.Group;
  /** Le ciel au-dessus du mur du fond, quand le fond de la scène est transparent (porte ouverte sur le monde). */
  skyShield: THREE.Mesh;
  /** Les ombres douces au pied des objets. */
  shadows: THREE.Mesh;
  /** Portes de la penderie : pivots à tourner autour de y (0 fermées ; au repos, `WARDROBE_REST`). */
  wardrobeDoors: [THREE.Object3D, THREE.Object3D];
  /** Pend un maillot par couleur (`RACK_SIZE` au plus) ; cache les cintres en trop. */
  setRack(colors: readonly number[]): void;
  /** Le dessin du tableau, posé sur son fond blanc : on le découvre de gauche à droite (`revealBoard`). */
  board: { mesh: THREE.Mesh; texture: THREE.CanvasTexture };
  /** Découvre le dessin du tableau : 0 rien, 1 tout. Sans repeindre : renvoyer la texture au GPU coûtait 20 ms par image. */
  revealBoard(reveal: number): void;
  poster: { mesh: THREE.Mesh; texture: THREE.CanvasTexture };
  screen: { mesh: THREE.Mesh; texture: THREE.CanvasTexture };
  /** Pose dans la vitrine une coupe, une médaille ou une forme voilée par défi, à la place des précédentes ; sa lumière suit `glow`. */
  setShowcase(s: Showcase): void;
  /** Éclaire la place `index` (une seule) ; aucune sans index. */
  highlight(index: number | undefined): void;
  /** D'où l'on regarde : la lueur, au fond de la caisse, s'aligne derrière sa place vue de là. */
  lookFrom(eye: THREE.Vector3Like): void;
  /** Ce qui change dans la vitrine : ses objets, sa lumière, la lueur derrière la place choisie. */
  showcase: { places: THREE.Group; strip: THREE.Mesh; highlight: THREE.Mesh };
  /** Les pastilles du vélo et des chaussures : vertes, l'appareil est connecté ; grises, à brancher. */
  setConnected(c: { bike: boolean; shoes: boolean }): void;
  /** Le vélo est sur son support, ou parti : sa pastille le suit. */
  setBikeOnStand(on: boolean): void;
  /** Le point rouge sur l'enveloppe : des nouveautés attendent. */
  newsDot: THREE.Mesh;
  /** La porte du garage : 0 fermée, 1 levée. */
  setDoor(open: number): void;
  /** Où poser le vélo : sous son axe arrière, sur le support (roue avant vers +x). */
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
  const sunPatch = new THREE.Mesh(tint(new THREE.ShapeGeometry(sunShape), 0xfff0c4, 0.16).rotateX(-Math.PI / 2), veilMaterial());
  sunPatch.position.y = 0.002;
  root.add(sunPatch);

  // La penderie, adossée au mur de gauche : construite de face, puis tournée vers la pièce. Porte gauche grande ouverte
  // (son miroir regarde la pièce), porte droite entrouverte : on voit les maillots pendus.
  const L = OBJECTS.wardrobe;
  const [ld, lh, lw] = size(L);
  const [lx, , lz] = centerOf(L);
  const locker = new THREE.Group();
  locker.position.set(lx, 0, lz);
  locker.rotation.y = Math.PI / 2;
  root.add(locker);
  const t = 0.03;
  box(lw, lh - 0.08, t, C.lockerIn, 0, lh / 2 + 0.04, -ld / 2 + t / 2, locker); // fond
  for (const s of [-1, 1]) box(t, lh - 0.08, ld, C.locker, (s * (lw - t)) / 2, lh / 2 + 0.04, 0, locker); // côtés
  box(lw + 0.04, 0.05, ld + 0.04, C.lockerTrim, 0, lh - 0.025, 0.005, locker); // corniche
  box(lw, 0.08, ld, C.lockerTrim, 0, 0.04, 0, locker); // socle
  box(lw - 2 * t, 0.02, ld - t, C.locker, 0, lh - 0.36, 0.01, locker); // étagère haute
  box(lw - 2 * t, 0.02, ld - t, C.locker, 0, 0.36, 0.01, locker); // étagère basse
  // Des maillots pliés en bas.
  [0xff8a3c, 0x16181d, 0x5be3c9, 0xf4f4f0].forEach((c, i) => box(0.26, 0.05, 0.26, c, -0.15 + (i % 2) * 0.3, 0.4 + Math.floor(i / 2) * 0.055, 0.02, locker));
  // La tringle et ses cintres : un maillot par cintre, de la couleur d'un maillot qu'on possède (`setRack`).
  const railY = lh - 0.46;
  const rail = cylinder(0.011, lw - 2 * t, C.metal, locker, 8);
  rail.rotation.z = Math.PI / 2;
  rail.position.set(0, railY, 0);
  const hangers: { group: THREE.Group; cloth: THREE.MeshStandardMaterial }[] = [];
  for (let i = 0; i < RACK_SIZE; i++) {
    const group = new THREE.Group();
    group.position.set(-0.24 + i * 0.16, railY, 0.02);
    group.scale.setScalar(0.8); // en travers, un maillot tient dans la profondeur de la penderie
    group.rotation.y = Math.PI / 2 + (i - 1.5) * 0.08; // la face vers la pièce, en éventail
    locker.add(group);
    const cloth = new THREE.Group();
    const trim = new THREE.Group();
    group.add(cloth, trim);
    box(0.012, 0.06, 0.012, C.metal, 0, -0.02, 0, trim); // crochet
    box(0.3, 0.012, 0.012, C.darker, 0, -0.06, 0, trim); // cintre
    box(0.1, 0.025, 0.035, 0x16181d, 0, -0.085, 0, trim); // col
    box(0.32, 0.05, 0.032, i % 2 ? 0xf4f4f0 : 0x16181d, 0, -0.46, 0, trim); // bande du bas
    box(0.32, 0.5, 0.03, 0xffffff, 0, -0.33, 0, cloth); // corps
    for (const s of [-1, 1]) box(0.12, 0.16, 0.03, 0xffffff, s * 0.2, -0.14, 0, cloth).rotation.z = s * -0.55; // manches
    // Les cintres ne projettent pas d'ombre : ils sont dans l'ombre de la penderie.
    group.traverse((o) => (o.castShadow = false));
    mergeStatic(trim);
    mergeStatic(cloth);
    const mesh = cloth.children[0] as THREE.Mesh;
    hangers.push({ group, cloth: mesh.material as THREE.MeshStandardMaterial });
  }
  const setRack = (colors: readonly number[]) =>
    hangers.forEach((h, i) => {
      h.group.visible = i < colors.length;
      if (i < colors.length) h.cloth.color.set(colors[i]!);
    });
  setRack([0x5be3c9]);
  const doors: THREE.Object3D[] = [];
  [-1, 1].forEach((side) => {
    const pivot = new THREE.Group();
    pivot.position.set((side * lw) / 2, 0, ld / 2 + 0.012);
    locker.add(pivot);
    const dw = lw / 2 - 0.01;
    box(dw, lh - 0.14, 0.024, C.lockerDoor, (-side * dw) / 2, lh / 2 - 0.02, 0, pivot);
    box(dw - 0.1, lh - 0.5, 0.012, C.locker, (-side * dw) / 2, lh / 2 - 0.02, 0.016, pivot); // panneau
    box(0.02, 0.14, 0.025, C.metal, -side * (dw - 0.05), lh / 2, 0.025, pivot); // poignée
    if (side < 0) {
      // Le miroir, à l'intérieur de la porte grande ouverte : il regarde la pièce.
      box(dw - 0.08, lh - 0.6, 0.008, 0xd7e8ee, (-side * dw) / 2, lh / 2 + 0.05, -0.017, pivot).castShadow = false;
      const glint = box(0.05, lh - 0.9, 0.004, 0xffffff, (-side * dw) / 2 - 0.05, lh / 2 + 0.15, -0.022, pivot);
      glint.rotation.z = 0.25;
      glint.castShadow = false;
    }
    doors.push(pivot);
  });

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

  // La grande affiche du parcours, dans son cadre d'acier.
  const P = OBJECTS.poster;
  const [pw, ph] = size(P);
  const [px, py] = centerOf(P);
  const poster = paintedPlane(pw, ph, canvases.poster, root);
  poster.mesh.position.set(px, py, ROOM.back + 0.03);
  for (const s of [-1, 1]) {
    box(pw + 0.07, 0.035, 0.05, C.darker, px, py + s * (ph / 2 + 0.0175), ROOM.back + 0.025, root);
    box(0.035, ph, 0.05, C.darker, px + s * (pw / 2 + 0.0175), py, ROOM.back + 0.025, root);
  }

  // La vitrine des défis : la caisse rejoint la pièce ; le verre, la lumière et les places restent à part (`setShowcase`).
  root.add(showcaseCase());
  const SC = OBJECTS.showcase;
  const [scx, scy] = centerOf(SC);
  const front = new THREE.Mesh(glass(new THREE.PlaneGeometry(SC.max[0] - SC.min[0], SC.max[1] - SC.min[1])), veilMaterial());
  front.position.set(scx, scy, SC.max[2] - 0.004);
  root.add(front);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(SC.max[0] - SC.min[0] - 2 * SHOWCASE_FRAME, 0.012, 0.012), new THREE.MeshBasicMaterial({ color: SHOWCASE_DIM }));
  strip.position.set(scx, SC.max[1] - SHOWCASE_FRAME - 0.01, SC.max[2] - 0.04);
  root.add(strip);
  const glowPlate = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffe2a0 }));
  glowPlate.visible = false;
  root.add(glowPlate);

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
  const [bx0, , bz0] = centerOf(BENCH);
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

  // Le petit support du vélo, sous l'axe arrière : le vélo y tient debout, roue au sol.
  const K = OBJECTS.bike;
  const [kw] = size(K);
  const [kx, , kz] = centerOf(K);
  const bikeAt = new THREE.Vector3(K.min[0] + 0.42, 0, kz);
  box(0.24, 0.03, 0.26, C.woodDark, bikeAt.x, 0.015, kz, root);
  for (const s of [-1, 1]) {
    box(0.035, 0.27, 0.035, C.wood, bikeAt.x, 0.165, kz + s * 0.075, root);
    box(0.06, 0.025, 0.04, C.wood, bikeAt.x, 0.31, kz + s * 0.075, root);
  }

  // Le paillasson des chaussures de course ; la paire est un modèle posé par la vue (`garage-shoes.ts`).
  const [sx0, , sz0] = centerOf(OBJECTS.shoes);
  box(0.85, MAT_TOP, 0.42, C.mat, sx0, MAT_TOP / 2, sz0, root);

  // Les pastilles : au moyeu arrière côté caméra, et au bout du paillasson, à côté des chaussures.
  const dot = (x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), new THREE.MeshBasicMaterial({ color: OFF }));
    m.position.set(x, y, z);
    root.add(m);
    return m;
  };
  const bikeDot = dot(bikeAt.x, 0.345, kz + 0.1);
  const shoeDot = dot(sx0 - 0.34, 0.045, sz0 + 0.13);
  const setConnected = (c: { bike: boolean; shoes: boolean }) => {
    bikeDot.material.color.setHex(c.bike ? ON : OFF);
    shoeDot.material.color.setHex(c.shoes ? ON : OFF);
  };

  const setBikeOnStand = (on: boolean) => {
    bikeDot.visible = on;
  };

  // Fond transparent, la route paraîtrait aussi à travers la verrière : le ciel reste, de la hauteur des murs au zénith.
  const skyShield = new THREE.Mesh(new THREE.PlaneGeometry(30, 12), new THREE.MeshBasicMaterial({ color: SKY }));
  skyShield.position.set(0, H + 6, ROOM.back - 0.02);
  skyShield.visible = false;
  root.add(skyShield);

  let shown: { places: THREE.Group; shelves: THREE.Mesh | undefined; total: number } | undefined;
  const showcaseHost = new THREE.Group();
  root.add(showcaseHost);
  const setShowcase = (sc: Showcase) => {
    if (shown) {
      for (const o of [shown.places, shown.shelves]) {
        o?.traverse((x) => {
          const mesh = x as THREE.Mesh;
          mesh.geometry?.dispose();
          (mesh.material as THREE.Material | undefined)?.dispose();
        });
        o?.removeFromParent();
      }
    }
    const { places, shelves } = placesOf(sc);
    materials.clear();
    showcaseHost.add(places);
    if (shelves) showcaseHost.add(shelves);
    shown = { places, shelves, total: sc.total };
    (strip.material as THREE.MeshBasicMaterial).color.lerpColors(SHOWCASE_DIM, SHOWCASE_LIT, 0.25 + 0.75 * sc.glow);
    lit = undefined;
    glowPlate.visible = false;
  };
  let lit: number | undefined;
  let eye: THREE.Vector3Like | undefined;
  // Au fond de la caisse, 9 cm derrière les objets : vue de biais, la lueur glisserait sur la voisine. Elle est donc
  // posée dans le prolongement du regard, agrandie d'autant.
  const placeGlow = () => {
    const face = shown && lit !== undefined && lit >= 0 && lit < shown.total ? placeFaces(shown.total)[lit] : undefined;
    glowPlate.visible = !!face;
    if (!face) return;
    const z = OBJECTS.showcase.min[2] + 0.014;
    const [x, y, faceZ] = centerOf(face);
    const k = eye ? (eye.z - z) / (eye.z - faceZ) : 1;
    const from = eye ?? { x, y };
    glowPlate.scale.set((face.max[0] - face.min[0]) * k, (face.max[1] - face.min[1]) * k, 1);
    glowPlate.position.set(from.x + (x - from.x) * k, from.y + (y - from.y) * k, z);
  };
  const highlight = (index: number | undefined) => {
    lit = index;
    placeGlow();
  };
  const lookFrom = (from: THREE.Vector3Like) => {
    eye = { x: from.x, y: from.y, z: from.z };
    placeGlow();
  };
  const showcaseParts = { get places() { return shown?.places ?? showcaseHost; }, strip, highlight: glowPlate };

  const shadows = contactShadows(
    [
      [lx + 0.05, lz, 0.9, 1],
      [bx0, bz0, 1.6, 0.7],
      [kx, kz, kw + 0.3, 0.55],
      [sx0, sz0, 1.1, 0.6],
      [plantX, plantZ, 0.45, 0.4],
      [centerOf(DESK)[0], centerOf(DESK)[2], 1.1, 0.9],
    ],
    root,
  );

  // Ce qui ne bouge pas seul se dessine d'un bloc ; ce qui bouge ou se cache, d'un bloc par pièce mobile.
  for (const part of [...doors, ...slats, shell, roof]) mergeStatic(part);
  mergeStatic(root, [shell, roof, ...doors, ...slats, ...hangers.map((h) => h.group), bikeDot, shoeDot, newsDot, skyShield, front, strip, glowPlate, showcaseHost]);

  materials.clear();

  return {
    root,
    roof,
    skyShield,
    shadows,
    wardrobeDoors: doors as [THREE.Object3D, THREE.Object3D],
    setRack,
    board,
    revealBoard,
    poster,
    screen,
    setConnected,
    setBikeOnStand,
    setShowcase,
    highlight,
    lookFrom,
    showcase: showcaseParts,
    newsDot,
    setDoor,
    bikeAt,
  };
}
