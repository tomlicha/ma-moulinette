import * as THREE from 'three/webgpu';
import { color } from 'three/tsl';
import { describe, expect, it, vi } from 'vitest';
import { drain } from '../../shared/util/background';
import { boundsSteps, compileLatentLots, compileNearbyLots, LATENT_LOT, compileRest, compileUnseen, instancedSteps, programSampleSteps, programSamples, type Compiler } from './precompile';

const origin = new THREE.Vector3();

/** Un panneau à `x` mètres, avec son image à lui. */
function sign(x: number, material: THREE.Material = new THREE.MeshBasicNodeMaterial({ map: new THREE.Texture() })) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), material);
  m.position.x = x;
  m.updateMatrixWorld();
  return m;
}

function sceneOf(...objects: THREE.Object3D[]) {
  const scene = new THREE.Scene();
  scene.add(...objects);
  scene.updateMatrixWorld();
  return scene;
}

describe('programSamples', () => {
  it('ne garde qu’un des panneaux qui ne diffèrent que par leur image : le plus proche', () => {
    const near = sign(100);
    expect(programSamples(sceneOf(sign(900), near, sign(400)), origin)).toEqual([near]);
  });

  it('distingue ce qui change le programme : un réglage du matériau, une image en plus, un lot d’instances', () => {
    const plain = sign(1);
    const twoSided = sign(2, new THREE.MeshBasicNodeMaterial({ map: new THREE.Texture(), side: THREE.DoubleSide }));
    const bare = sign(3, new THREE.MeshBasicNodeMaterial());
    const lot = new THREE.InstancedMesh(plain.geometry, plain.material, 2);
    lot.setMatrixAt(0, new THREE.Matrix4().makeTranslation(4, 0, 0));
    lot.setMatrixAt(1, new THREE.Matrix4().makeTranslation(5, 0, 0));
    expect(programSamples(sceneOf(plain, twoSided, bare, lot), origin)).toHaveLength(4);
  });

  it('prépare chaque matériau à nœuds, dont le programme lui est propre', () => {
    const node = () => {
      const m = new THREE.MeshStandardNodeMaterial();
      m.colorNode = color(0xff0000) as unknown as NonNullable<THREE.MeshStandardNodeMaterial['colorNode']>;
      return sign(1, m);
    };
    expect(programSamples(sceneOf(node(), node()), origin)).toHaveLength(2);
  });

  it('prépare aussi les particules (des sprites instanciés), même masquées', () => {
    const sprite = new THREE.Sprite(new THREE.SpriteNodeMaterial());
    sprite.count = 40;
    sprite.visible = false;
    expect(programSamples(sceneOf(sprite), origin)).toEqual([sprite]);
  });

  it('commence par le plus proche, même masqué', () => {
    const far = sign(500, new THREE.MeshBasicNodeMaterial());
    const near = sign(50);
    near.visible = false;
    expect(programSamples(sceneOf(far, near), origin)).toEqual([near, far]);
  });
});

describe('compileUnseen', () => {
  it('rend l’objet et ses parents visibles et dans le champ le temps de l’appel, puis les remet comme avant', () => {
    const mesh = sign(1);
    mesh.visible = false;
    const group = new THREE.Group();
    group.visible = false;
    group.add(mesh);
    const scene = sceneOf(group);
    let seen: boolean[] = [];
    const renderer: Compiler = {
      compileAsync: () => {
        seen = [mesh.visible, group.visible, mesh.frustumCulled];
        return new Promise(() => {}); // encore en cours : tout doit déjà être remis
      },
    };
    void compileUnseen(renderer, mesh, new THREE.PerspectiveCamera(), scene);
    expect(seen).toEqual([true, true, false]);
    expect([mesh.visible, group.visible, mesh.frustumCulled]).toEqual([false, false, true]);
  });

  it('met aussi dans le champ tout ce qui pend sous l’objet, puis rend à chacun son réglage', () => {
    // Un coureur préparé est un groupe : three.js teste chacun de ses maillages contre la caméra, pas le groupe.
    const near = sign(1);
    const wheel = sign(2);
    const never = sign(3);
    never.frustumCulled = false;
    near.add(wheel);
    const rider = new THREE.Group().add(near, never);
    let seen: boolean[] = [];
    const renderer: Compiler = {
      compileAsync: () => {
        seen = [near.frustumCulled, wheel.frustumCulled, never.frustumCulled];
        return new Promise(() => {});
      },
    };
    void compileUnseen(renderer, rider, new THREE.PerspectiveCamera(), sceneOf());
    expect(seen).toEqual([false, false, false]);
    expect([near.frustumCulled, wheel.frustumCulled, never.frustumCulled]).toEqual([true, true, false]);
  });
});

describe('compileRest', () => {
  const scene = sceneOf(sign(1), sign(2, new THREE.MeshBasicNodeMaterial()), sign(3, new THREE.MeshStandardNodeMaterial()));
  const camera = new THREE.PerspectiveCamera();
  const now = () => Promise.resolve();

  it('prépare chaque programme, et passe au suivant quand l’un échoue', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const compileAsync = vi.fn().mockRejectedValueOnce(new Error('refusé')).mockResolvedValue(undefined);
    await compileRest({ compileAsync }, scene, camera, () => true, now);
    expect(compileAsync).toHaveBeenCalledTimes(3);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('s’arrête dès que la vue n’est plus là', async () => {
    const compileAsync = vi.fn().mockResolvedValue(undefined);
    let left = 1;
    await compileRest({ compileAsync }, scene, camera, () => left-- > 0, now);
    expect(compileAsync).toHaveBeenCalledOnce();
  });
});

describe('compileNearbyLots', () => {
  const material = new THREE.MeshStandardNodeMaterial();
  const lot = (x: number) => {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, 2);
    m.position.x = x;
    m.visible = false; // la case est loin : cachée
    m.updateMatrixWorld();
    return m;
  };
  const camera = new THREE.PerspectiveCamera();
  const wait = () => Promise.resolve();

  /** Une exécution qui s'arrête dès qu'il n'y a plus rien de proche à préparer, ou quand `onIdle` le demande. */
  async function run(compileAsync: Compiler['compileAsync'], scene: THREE.Scene, onIdle: () => boolean = () => true, reach = 1200) {
    let stopped = false;
    await compileNearbyLots({ compileAsync }, scene, camera, () => !stopped, {
      wait,
      idle: async () => {
        stopped = onIdle();
      },
      reach,
    });
  }

  it('prépare chaque lot d’instances à part, le plus proche d’abord, sans dépasser la portée : three.js leur fait un état de nœuds par lot', async () => {
    const [far, mid, near, beyond] = [lot(900), lot(400), lot(100), lot(5000)] as const;
    const compileAsync = vi.fn().mockResolvedValue(undefined);
    await run(compileAsync, sceneOf(far, mid, near, beyond));
    expect(compileAsync.mock.calls.map((c) => c[0])).toEqual([near, mid, far]);
  });

  it('suit la caméra : un lot devenu proche est préparé à son tour, et aucun ne l’est deux fois', async () => {
    const [a, b] = [lot(100), lot(3000)] as const;
    const compileAsync = vi.fn().mockResolvedValue(undefined);
    let idles = 0;
    await run(compileAsync, sceneOf(a, b), () => {
      if (++idles === 1) camera.position.x = 3000; // le cycliste a roulé
      return idles > 1;
    });
    camera.position.x = 0;
    expect(compileAsync.mock.calls.map((c) => c[0])).toEqual([a, b]);
  });

  it('passe au suivant quand l’un échoue', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const compileAsync = vi.fn().mockRejectedValueOnce(new Error('refusé')).mockResolvedValue(undefined);
    await run(compileAsync, sceneOf(lot(1), lot(2)));
    expect(compileAsync).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('avec `untilIdle`, rend la main quand tout ce qui est à portée est prêt, sans attendre ni rien relever de plus loin', async () => {
    const [near, far] = [lot(100), lot(900)] as const;
    const compileAsync = vi.fn().mockResolvedValue(undefined);
    const idle = vi.fn(() => Promise.resolve());
    await compileNearbyLots({ compileAsync }, sceneOf(near, far), camera, () => true, { wait, idle, reach: 350, untilIdle: true });
    expect(compileAsync.mock.calls.map((c) => c[0])).toEqual([near]);
    expect(idle).not.toHaveBeenCalled();
  });

  it('s’arrête dès que la vue n’est plus là', async () => {
    const compileAsync = vi.fn().mockResolvedValue(undefined);
    let left = 2; // la boucle, puis le premier lot
    await compileNearbyLots({ compileAsync }, sceneOf(lot(1), lot(2), lot(3)), camera, () => left-- > 0, { wait, idle: wait });
    expect(compileAsync).toHaveBeenCalledTimes(1);
  });
});

describe('compileLatentLots', () => {
  const material = new THREE.MeshStandardNodeMaterial();
  const lot = (latent = true, visible = false) => {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, 2);
    m.count = 0;
    m.visible = visible;
    if (latent) m.userData[LATENT_LOT] = true;
    return m;
  };
  const camera = new THREE.PerspectiveCamera();
  const wait = () => Promise.resolve();

  it('prépare chaque lot latent caché, un à la fois, et le laisse caché', async () => {
    const [a, b] = [lot(), lot()] as const;
    const states: boolean[] = [];
    const compileAsync = vi.fn().mockImplementation((object: THREE.Object3D) => {
      states.push(object.visible); // montré le temps de l’appel seulement
      return Promise.resolve();
    });
    await compileLatentLots({ compileAsync }, sceneOf(a, b), camera, () => true, { wait });
    expect(new Set(compileAsync.mock.calls.map((c) => c[0]))).toEqual(new Set([a, b]));
    expect(states).toEqual([true, true]);
    expect(a.visible).toBe(false);
    expect(b.visible).toBe(false);
  });

  it('ne touche ni aux lots non latents, ni à ceux déjà montrés', async () => {
    const compileAsync = vi.fn().mockResolvedValue(undefined);
    await compileLatentLots({ compileAsync }, sceneOf(lot(false), lot(true, true)), camera, () => true, { wait });
    expect(compileAsync).not.toHaveBeenCalled();
  });

  it('saute un lot montré pendant l’attente : son premier dessin l’a déjà préparé', async () => {
    const lots = [lot(), lot()];
    const compileAsync = vi.fn().mockResolvedValue(undefined);
    await compileLatentLots({ compileAsync }, sceneOf(...lots), camera, () => true, {
      wait: async () => {
        for (const m of lots) m.visible = true;
      },
    });
    expect(compileAsync).not.toHaveBeenCalled();
  });

  it('s’arrête dès que la vue n’est plus là', async () => {
    const compileAsync = vi.fn().mockResolvedValue(undefined);
    let left = 1; // le premier lot, puis plus rien
    await compileLatentLots({ compileAsync }, sceneOf(lot(), lot(), lot()), camera, () => left-- > 0, { wait });
    expect(compileAsync).toHaveBeenCalledTimes(1);
  });
});

describe('programSampleSteps', () => {
  it('rend la main entre deux objets et donne le même résultat que programSamples', () => {
    const near = sign(100);
    const scene = sceneOf(sign(900), near, sign(400));
    const steps = programSampleSteps(scene, origin);
    let pauses = 0;
    let r = steps.next();
    while (!r.done) {
      pauses++;
      r = steps.next();
    }
    expect(pauses).toBeGreaterThanOrEqual(3); // un `yield` par objet dessinable
    expect(r.value).toEqual(programSamples(scene, origin));
    expect(r.value).toEqual([near]);
  });
});

describe('boundsSteps', () => {
  it('calcule la sphère englobante de ce qui sera testé contre le champ, objet par objet', () => {
    const plain = sign(10);
    const lot = new THREE.InstancedMesh(plain.geometry.clone(), plain.material, 2);
    lot.setMatrixAt(0, new THREE.Matrix4().makeTranslation(4, 0, 0));
    lot.setMatrixAt(1, new THREE.Matrix4().makeTranslation(9, 0, 0));
    const scene = sceneOf(plain, lot);
    expect(plain.geometry.boundingSphere).toBeNull();
    expect(lot.boundingSphere).toBeNull();
    const steps = boundsSteps(scene);
    expect(steps.next().done).toBe(false);
    drain(steps);
    expect(plain.geometry.boundingSphere).not.toBeNull();
    expect(lot.boundingSphere).not.toBeNull();
    expect(lot.boundingSphere!.radius).toBeGreaterThan(2); // les deux instances, pas une
  });

  it('laisse de côté les objets masqués, et les lots d’instances jamais écartés du champ (leur sphère dépend de leur nombre)', () => {
    const hidden = sign(1);
    hidden.visible = false;
    const lot = new THREE.InstancedMesh(sign(2).geometry, new THREE.MeshBasicNodeMaterial(), 1);
    lot.frustumCulled = false;
    drain(boundsSteps(sceneOf(hidden, lot)));
    expect(hidden.geometry.boundingSphere).toBeNull();
    expect(lot.boundingSphere).toBeNull();
  });

  it('prépare aussi la géométrie d’un objet jamais écarté du champ : compileAsync la calcule de toute façon', () => {
    const always = sign(2);
    always.frustumCulled = false;
    drain(boundsSteps(sceneOf(always)));
    expect(always.geometry.boundingSphere).not.toBeNull();
  });
});

describe('instancedSteps : le relevé ne fige pas la page', () => {
  /** Une scène de 6 000 objets ordinaires et de quelques lots, comme le Col (13 000 objets, 6 000 lots). */
  const bigScene = () => {
    const scene = new THREE.Scene();
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshBasicMaterial();
    for (let i = 0; i < 6000; i++) scene.add(new THREE.Mesh(geometry, material));
    const lots = [100, 400].map((x) => {
      const m = new THREE.InstancedMesh(geometry, material, 2);
      m.position.x = x;
      return m;
    });
    scene.add(...lots);
    scene.updateMatrixWorld(true);
    return { scene, lots };
  };

  it('se parcourt par tranches, et rend les mêmes lots, du plus proche au plus lointain', () => {
    const { scene, lots } = bigScene();
    const steps = instancedSteps(scene, origin, new WeakSet(), 1200);
    let pauses = 0;
    let r = steps.next();
    while (!r.done) {
      pauses++;
      r = steps.next();
    }
    expect(r.value).toEqual(lots);
    // Parcourir 6 000 objets d'un bloc coûte 2 ms sur ordinateur, 8 ms sur un téléphone, à chaque relevé.
    expect(pauses).toBeGreaterThanOrEqual(6);
  });

  it('ne recalcule pas les matrices de toute la scène : le moteur les tient à jour à chaque image', () => {
    const { scene } = bigScene();
    const spy = vi.spyOn(scene, 'updateMatrixWorld');
    drain(instancedSteps(scene, origin, new WeakSet(), 1200));
    expect(spy).not.toHaveBeenCalled();
  });
});
