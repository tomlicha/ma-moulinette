import * as THREE from 'three/webgpu';

/** Où poser un dessin : la peau du maillot portée par certains os, vue dans le repère d'un os à la pose de liaison. */
export interface DecalTarget {
  /** L'os dont le repère sert aux coordonnées (`chest`, `upperarm_l`…). */
  frame: string;
  /** Les os qui portent la surface : un sommet en dépend s'ils pèsent plus de la moitié de ses poids. */
  carriers: ReadonlySet<string>;
  /** Les zones de la matière (`REGION`) qui reçoivent le dessin. */
  regions: ReadonlySet<number>;
  /**
   * Fondu au raccord de deux dessins (le buste et la manche) : le dessin s'efface le long des triangles, de la part
   * `[début, plein]` du poids portée par `carriers` (0 avant `début`, 1 dès `plein`), au lieu de s'arrêter net sur une
   * dentelle de triangles. Chaque sommet reçoit alors un attribut `fade`, à lire comme opacité. Les bords de la zone
   * (l'ourlet, le col) restent francs.
   */
  feather?: readonly [number, number];
  /**
   * Recouvrement sans bavure d'une zone étroite (la bande de couleur du maillot sur le cuissard) : les triangles qui n'ont
   * qu'un sommet dans la zone sont gardés aussi, ce sommet-là moins opaque (`fade`), pour ne laisser aucun liseré de la
   * couleur dessous à la lisière.
   */
  soft?: boolean;
}

/** L'étendue de la surface visée dans le repère de l'os : de quoi normaliser les coordonnées de texture. */
export interface Bounds {
  min: THREE.Vector3;
  max: THREE.Vector3;
  /** Le centre de gravité des sommets visés. */
  centre: THREE.Vector3;
}

/** Les coordonnées de texture des trois sommets d'un triangle (positions et normales dans le repère de l'os), ou rien pour l'écarter. */
export type Projection = (p: THREE.Vector3[], n: THREE.Vector3[]) => (readonly [number, number])[] | undefined;

/** Décollement du dessin (m) : il ne scintille pas avec le maillot. */
const LIFT = 0.0015;
/** Opacité, sous `soft`, d'un sommet hors de la zone : assez pour cacher le liseré, pas pour se lire. */
const SOFT_EDGE = 1;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * La peau qui porte un dessin : les triangles visés, avec leurs os, leurs poids et leurs normales lissées, repris du
 * modèle pour que le dessin suive le corps dans toutes les poses et s'éclaire comme lui. `projection` reçoit l'étendue
 * de la surface et rend la projection à utiliser. Rien (`undefined`) si aucun triangle n'est retenu.
 */
export function buildDecal(source: THREE.SkinnedMesh, target: DecalTarget, projection: (b: Bounds) => Projection): THREE.BufferGeometry | undefined {
  const g = source.geometry;
  const [position, normal, joints, weights, region] = ['position', 'normal', 'skinIndex', 'skinWeight', '_region'].map((n) => g.getAttribute(n)) as THREE.BufferAttribute[];
  const { bones, boneInverses } = source.skeleton;
  const frameAt = bones.findIndex((b) => b.name === target.frame);
  if (frameAt < 0) return undefined;
  const toFrame = boneInverses[frameAt]!.clone().multiply(source.bindMatrix);
  const normalToBind = new THREE.Matrix3().getNormalMatrix(source.bindMatrix);
  const normalToFrame = new THREE.Matrix3().getNormalMatrix(toFrame);
  const faded = target.feather !== undefined || target.soft === true;

  /** Par sommet : 1 s'il est dans la zone et porté en majorité par `carriers` (il fixe l'étendue du dessin), et son opacité. */
  const usable = new Uint8Array(position!.count);
  const inRegion = new Uint8Array(position!.count);
  /** Sous `soft` : dans la zone et au moins en partie porté par `carriers` (le dessin ne déborde pas sur un autre membre). */
  const near = new Uint8Array(position!.count);
  const fade = new Float32Array(position!.count);
  const bounds: Bounds = { min: new THREE.Vector3(Infinity, Infinity, Infinity), max: new THREE.Vector3(-Infinity, -Infinity, -Infinity), centre: new THREE.Vector3() };
  const p = new THREE.Vector3();
  let used = 0;
  for (let i = 0; i < position!.count; i++) {
    if (!target.regions.has(Math.round(region!.getX(i)))) continue;
    inRegion[i] = 1;
    let carried = 0;
    let total = 0;
    for (let k = 0; k < 4; k++) {
      const w = weights!.getComponent(i, k);
      total += w;
      if (target.carriers.has(bones[joints!.getComponent(i, k)]!.name)) carried += w;
    }
    const share = total > 0 ? carried / total : 0;
    if (share > 0.25) near[i] = 1;
    if (target.feather) fade[i] = smoothstep(target.feather[0], target.feather[1], share);
    if (share <= 0.5) continue;
    usable[i] = 1;
    if (!target.feather) fade[i] = 1;
    used++;
    p.fromBufferAttribute(position!, i).applyMatrix4(toFrame);
    bounds.min.min(p);
    bounds.max.max(p);
    bounds.centre.add(p);
  }
  if (!used) return undefined;
  bounds.centre.divideScalar(used);
  const project = projection(bounds);

  const out = { position: [] as number[], normal: [] as number[], uv: [] as number[], skinIndex: [] as number[], skinWeight: [] as number[], fade: [] as number[] };
  const index = g.index!;
  const ps = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const ns = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let t = 0; t < index.count; t += 3) {
    const tri = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    if (target.soft) {
      if (!tri.some((i) => near[i])) continue;
    } else if (target.feather) {
      // Tous les sommets dans la zone (le bord de la zone reste franc) et l'un d'eux au moins visible.
      if (!tri.every((i) => inRegion[i]) || !tri.some((i) => fade[i]! > 0)) continue;
    } else if (!tri.every((i) => usable[i])) continue;
    tri.forEach((i, c) => {
      ps[c]!.fromBufferAttribute(position!, i).applyMatrix4(toFrame);
      ns[c]!.fromBufferAttribute(normal!, i).applyMatrix3(normalToFrame).normalize();
    });
    const uv = project(ps, ns);
    if (!uv) continue;
    tri.forEach((i, c) => {
      const n = ns[c]!.fromBufferAttribute(normal!, i).applyMatrix3(normalToBind).normalize();
      p.fromBufferAttribute(position!, i).applyMatrix4(source.bindMatrix).addScaledVector(n, LIFT);
      out.position.push(p.x, p.y, p.z);
      out.normal.push(n.x, n.y, n.z);
      out.uv.push(...uv[c]!);
      out.fade.push(target.soft ? (inRegion[i] ? 1 : SOFT_EDGE) : fade[i]!);
      for (let k = 0; k < 4; k++) {
        out.skinIndex.push(joints!.getComponent(i, k));
        out.skinWeight.push(weights!.getComponent(i, k));
      }
    });
  }
  if (!out.position.length) return undefined;
  const made = new THREE.BufferGeometry();
  made.setAttribute('position', new THREE.Float32BufferAttribute(out.position, 3));
  made.setAttribute('normal', new THREE.Float32BufferAttribute(out.normal, 3));
  made.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  made.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(out.skinIndex, 4));
  made.setAttribute('skinWeight', new THREE.Float32BufferAttribute(out.skinWeight, 4));
  if (faded) made.setAttribute('fade', new THREE.Float32BufferAttribute(out.fade, 1));
  return made;
}

/** Ramène vers le même tour les coordonnées d'un triangle à cheval sur la couture d'un dessin qui fait le tour (la texture se répète). */
export function unwrapAround(us: number[]): number[] {
  return Math.max(...us) - Math.min(...us) > 0.5 ? us.map((u) => (u < 0.5 ? u + 1 : u)) : us;
}

/** Projection du pourtour du tronc : l'angle autour de l'axe du buste (0,5 de face, couture dans le dos), la hauteur de la ceinture (0) au col (1). */
export const aroundTrunk = (b: Bounds): Projection => (ps) => {
  const us = unwrapAround(ps.map((p) => Math.atan2(p.x - b.centre.x, p.z - b.centre.z) / (2 * Math.PI) + 0.5));
  return ps.map((p, c) => [us[c]!, (p.y - b.min.y) / (b.max.y - b.min.y)] as const);
};

/**
 * Projection à plat sur le devant (`facing` 1) ou le dos (-1) du tronc : de gauche à droite comme on le regarde, la
 * hauteur de la ceinture (0) à `reach` de la hauteur du tronc (1 : le col ; le dos, penché sur le vélo, s'arrête plus
 * bas que le devant). Écarte les triangles qui regardent ailleurs, ou hors du dessin.
 */
export const onTrunkSide =
  (facing: 1 | -1, reach = 1) =>
  (b: Bounds): Projection =>
  (ps, ns) => {
    if ((ns.reduce((s, n) => s + n.z, 0) / 3) * facing < 0.2) return undefined;
    const uv = ps.map((p) => [(facing * (p.x - b.centre.x)) / (b.max.x - b.min.x) + 0.5, (p.y - b.min.y) / ((b.max.y - b.min.y) * reach)] as const);
    return [0, 1].some((a) => uv.every((c) => c[a]! < 0) || uv.every((c) => c[a]! > 1)) ? undefined : uv;
  };

/**
 * Projection autour d'une manche (l'os du bras suit l'axe y) : l'angle depuis le côté du buste (0 sous le bras, 0,5 à
 * l'extérieur, la couture est sous le bras), de l'épaule (1) vers la manche (0). `inward` : la direction du buste vue du bras.
 */
export const aroundSleeve =
  (inward: THREE.Vector3) =>
  (b: Bounds): Projection => {
    const e1 = new THREE.Vector3(inward.x, 0, inward.z).normalize();
    const e2 = new THREE.Vector3(0, 1, 0).cross(e1);
    const d = new THREE.Vector3();
    return (ps) => {
      const us = unwrapAround(
        ps.map((p) => {
          d.copy(p).sub(b.centre);
          const th = Math.atan2(d.dot(e2), d.dot(e1));
          return (th < 0 ? th + 2 * Math.PI : th) / (2 * Math.PI);
        }),
      );
      return ps.map((p, c) => [us[c]!, 1 - (p.y - b.min.y) / (b.max.y - b.min.y)] as const);
    };
  };

/**
 * Projection à plat sur le côté extérieur d'une cuisse (l'os suit l'axe y vers le genou, x vers la gauche du cycliste) :
 * `outer` vaut 1 pour la cuisse gauche, -1 pour la droite. De gauche à droite comme on regarde la cuisse de l'extérieur,
 * de la hanche (1) au genou (0). Écarte les triangles qui regardent ailleurs, ou hors du dessin.
 */
export const onThighSide =
  (outer: 1 | -1) =>
  (b: Bounds): Projection =>
  (ps, ns) => {
    if ((ns.reduce((s, n) => s + n.x, 0) / 3) * outer < 0.3) return undefined;
    const uv = ps.map((p) => [(outer * (p.z - b.centre.z)) / (b.max.z - b.min.z) + 0.5, 1 - (p.y - b.min.y) / (b.max.y - b.min.y)] as const);
    return [0, 1].some((a) => uv.every((c) => c[a]! < 0) || uv.every((c) => c[a]! > 1)) ? undefined : uv;
  };
