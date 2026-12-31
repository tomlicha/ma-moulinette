import * as THREE from 'three/webgpu';

/** Le long de la main depuis le poignet (m), où les doigts commencent à se replier ; l'angle le plus fermé (rad). */
const FROM_M = 0.065;
const MAX_RAD = 2.1;

/**
 * Les doigts d'une main qui se referment sur un bras : les modèles n'ont pas d'os de doigts, la main est donc pliée dans
 * son maillage (une forme à fondre, « morph target ») à partir de la pose de liaison. Au-delà de `FROM_M`, chaque sommet
 * de la main s'enroule autour d'un cylindre de rayon `radius`, du côté de la paume (`toward` : le signe de x dans le repère
 * de l'os). Rend de quoi doser la prise, de 0 (main ouverte) à 1.
 */
export function handCurl(avatar: THREE.Object3D, bone: string, toward: 1 | -1, radius: number): (k: number) => void {
  const meshes: { mesh: THREE.SkinnedMesh; target: number }[] = [];
  avatar.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const index = mesh.skeleton.bones.findIndex((b) => b.name === bone);
    if (index < 0) return;
    const target = curlTarget(mesh, index, `${bone} ${toward} ${radius}`, toward, radius);
    if (target !== undefined) meshes.push({ mesh, target });
  });
  return (k) => {
    for (const { mesh, target } of meshes) mesh.morphTargetInfluences![target] = k;
  };
}

/** La forme pliée de la main dans la géométrie de `mesh` (partagée entre copies : ajoutée une fois), et son rang. */
function curlTarget(mesh: THREE.SkinnedMesh, bone: number, key: string, toward: 1 | -1, radius: number): number | undefined {
  const geometry = mesh.geometry;
  const known = (geometry.userData.curls ??= {}) as Record<string, number>;
  if (known[key] === undefined) {
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const joints = geometry.getAttribute('skinIndex');
    const weights = geometry.getAttribute('skinWeight');
    const toBone = new THREE.Matrix4().multiplyMatrices(mesh.skeleton.boneInverses[bone]!, mesh.bindMatrix);
    const back = toBone.clone().invert();
    const toBoneNormal = new THREE.Matrix3().getNormalMatrix(toBone);
    const backNormal = new THREE.Matrix3().getNormalMatrix(back);
    const moved = new Float32Array(position.count * 3);
    const turned = new Float32Array(position.count * 3);
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const q = new THREE.Vector3();
    let any = false;
    for (let i = 0; i < position.count; i++) {
      let w = 0;
      for (let c = 0; c < 4; c++) if (joints.getComponent(i, c) === bone) w += weights.getComponent(i, c);
      if (w <= 0) continue;
      p.fromBufferAttribute(position, i);
      const local = q.copy(p).applyMatrix4(toBone);
      const s = local.y - FROM_M;
      if (s <= 0) continue;
      const angle = Math.min(MAX_RAD, s / radius);
      const rest = s - angle * radius; // au-delà du tour, le bout continue tout droit
      const r = radius - toward * local.x;
      local.x = toward * (radius - r * Math.cos(angle) + rest * Math.sin(angle));
      local.y = FROM_M + r * Math.sin(angle) + rest * Math.cos(angle);
      local.applyMatrix4(back).sub(p).multiplyScalar(w).toArray(moved, i * 3);
      any = true;
      if (!normal) continue;
      n.fromBufferAttribute(normal, i);
      const m = q.copy(n).applyMatrix3(toBoneNormal);
      const x = toward * m.x;
      const y = m.y;
      m.x = toward * (x * Math.cos(angle) + y * Math.sin(angle));
      m.y = y * Math.cos(angle) - x * Math.sin(angle);
      m.applyMatrix3(backNormal).normalize().sub(n).multiplyScalar(w).toArray(turned, i * 3);
    }
    if (!any) return undefined;
    const positions = (geometry.morphAttributes.position ??= []);
    geometry.morphTargetsRelative = true;
    known[key] = positions.length;
    positions.push(new THREE.BufferAttribute(moved, 3));
    if (normal) (geometry.morphAttributes.normal ??= []).push(new THREE.BufferAttribute(turned, 3));
  }
  mesh.updateMorphTargets();
  return known[key];
}
