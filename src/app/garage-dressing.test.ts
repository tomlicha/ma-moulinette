import { describe, expect, it } from 'vitest';
import type { ClosetContent } from '../domain/progress/wardrobe/closet-content';
import { PIECES, SHOP_PIECES } from '../domain/progress/wardrobe/pieces';
import { EMPTY_WARDROBE, kitsOf, offerAt, tryOn, type Wardrobe } from '../domain/progress/wardrobe/wardrobe';
import type { DressState } from './dressing-state';
import { GarageDressing, type DressingDeps } from './garage-dressing';

const OFFER = offerAt(EMPTY_WARDROBE, 2);
const HELMET = PIECES.find((p) => p.slot === 'helmet' && p.from === 'base') ?? PIECES.find((p) => p.slot === 'helmet')!;

function rig(opts: { pending?: boolean; offer?: typeof OFFER; chooseClears?: boolean } = {}) {
  const calls: string[] = [];
  let pending = opts.pending ?? true;
  let sport: 'bike' | 'run' = 'bike';
  let shown: DressState | undefined;
  let current: Wardrobe = EMPTY_WARDROBE;
  let trial: { bike: unknown; run: unknown } | undefined | 'none' = 'none';
  let balance = 2000;
  let forSale = [...SHOP_PIECES];
  const content = (): ClosetContent => ({
    level: { level: 2, total: 0, into: 0, span: 1 } as unknown as ClosetContent['level'],
    owned: PIECES.filter((p) => p.from === 'base'),
    sport,
    outfit: {},
    figure: 'm',
    pending: pending ? { count: 1, level: 2, offer: opts.offer ?? OFFER } : undefined,
    challenges: [],
    balance,
    shop: forSale,
  });
  const deps: DressingDeps = {
    closet: {
      content,
      current: (): Wardrobe => current,
      wear: (slot, id) => calls.push(`wear ${slot} ${id}`),
      buy: (id) => {
        calls.push(`buy ${id}`);
        forSale = forSale.filter((p) => p.id !== id);
      },
      choose: (level, id) => {
        calls.push(`choose ${level} ${id}`);
        if (opts.chooseClears) pending = false;
      },
      chooseFigure: (f) => calls.push(`figure ${f}`),
    },
    chooseSport: (s) => {
      sport = s;
      calls.push(`sport ${s}`);
    },
    stage: {
      dress: () => calls.push('dress'),
      fit: (g) => calls.push(`fit ${g}`),
      turnTo: (t) => calls.push(`turn ${t}`),
      leave: () => calls.push('leave'),
    },
    view: {
      setFocus: (f) => calls.push(`focus ${f}`),
      setSpin: (d) => calls.push(`spin ${d}`),
      dressTrial: (k) => {
        trial = k;
        calls.push(k ? 'trial on' : 'trial off');
      },
    },
    panel: {
      show: (s) => {
        shown = s;
      },
      hide: () => calls.push('hide'),
    },
  };
  const d = new GarageDressing(deps);
  const openThere = () => d.open();
  return {
    d,
    openThere,
    calls,
    shown: () => shown!,
    trial: () => trial,
    setCurrent: (w: Wardrobe) => {
      current = w;
    },
    setBalance: (n: number) => {
      balance = n;
    },
    setPending: (v: boolean) => {
      pending = v;
    },
    clear: () => calls.splice(0),
  };
}

describe('GarageDressing', () => {
  it('ouvre : il s’avance, la caméra part tout de suite vers sa place, le panneau montre le maillot', () => {
    const r = rig();
    r.d.open();
    expect(r.d.isOpen).toBe(true);
    expect(r.calls).toEqual(['dress', 'focus rider']); // sans attendre qu'il soit là
    expect(r.shown()).toMatchObject({ mode: 'outfit', slot: 'jersey', page: 0, trying: undefined });
  });

  it('un emplacement du vélo touché pendant qu’il marche : la caméra va au vélo et y reste', () => {
    const r = rig();
    r.d.open();
    r.d.slot('frame');
    expect(r.calls.filter((c) => c.startsWith('focus'))).toEqual(['focus rider', 'focus bike']);
  });

  it('un emplacement du vélo : caméra sur le vélo, il se tourne vers lui ; un vêtement : retour', () => {
    const r = rig();
    r.openThere();
    r.clear();
    r.d.slot('frame');
    expect(r.calls).toEqual(['focus bike', 'turn bike']);
    expect(r.shown().slot).toBe('frame');
    r.clear();
    r.d.slot('helmet');
    expect(r.calls).toEqual(['focus rider', 'turn camera']);
  });

  it('ce que la caméra cadre (ce qu’un toucher bref ne doit pas fermer) : lui, puis le vélo, puis lui', () => {
    const r = rig();
    r.openThere();
    expect(r.d.subject).toBe('rider');
    r.d.slot('saddle');
    expect(r.d.subject).toBe('bike');
    r.d.slot('helmet');
    expect(r.d.subject).toBe('rider');
  });

  it('porter une pièce : enregistrée, avec son geste', () => {
    const r = rig();
    r.openThere();
    r.clear();
    r.d.wear('helmet', HELMET.id);
    expect(r.calls).toEqual([`wear helmet ${HELMET.id}`, 'fit head']);
    r.clear();
    r.d.wear('tyre', 'y');
    expect(r.calls).toEqual(['wear tyre y']);
  });

  it('essayer une offre : portée sans être enregistrée, avec son geste', () => {
    const r = rig();
    r.openThere();
    r.d.choice();
    r.clear();
    const piece = OFFER[0]!;
    r.d.tryOn(piece.id);
    expect(r.trial()).toEqual(kitsOf(tryOn(EMPTY_WARDROBE, piece.id, 'bike')));
    expect(r.calls.some((c) => c.startsWith('choose'))).toBe(false);
    expect(r.shown()).toMatchObject({ mode: 'choice', trying: piece.id });
  });

  it('je la prends : choisie, l’essai retiré', () => {
    const r = rig();
    r.openThere();
    r.d.choice();
    r.d.tryOn(OFFER[1]!.id);
    r.clear();
    r.d.take(OFFER[1]!.id);
    expect(r.calls).toEqual([`choose 2 ${OFFER[1]!.id}`, 'trial off']);
    expect(r.shown()).toMatchObject({ trying: undefined });
  });

  it('plus tard ou fermer : la tenue d’avant revient', () => {
    const r = rig();
    r.openThere();
    r.d.choice();
    r.d.tryOn(OFFER[0]!.id);
    r.clear();
    r.d.later();
    expect(r.calls).toContain('trial off');
    expect(r.shown()).toMatchObject({ mode: 'outfit', trying: undefined });
    r.d.choice();
    r.d.tryOn(OFFER[0]!.id);
    r.clear();
    r.d.close();
    expect(r.calls).toContain('trial off');
  });

  it('fermer : il retourne au mur, la caméra recule, plus de rotation', () => {
    const r = rig();
    r.openThere();
    r.d.spin(30);
    r.d.spin(15);
    expect(r.calls).toContain('spin 45');
    r.clear();
    r.d.close();
    expect(r.calls).toEqual(['leave', 'focus room', 'spin 0', 'hide']);
    expect(r.d.isOpen).toBe(false);
  });

  it('close est sans effet fermé', () => {
    const r = rig();
    r.d.close();
    expect(r.calls).toEqual([]);
  });

  it('passer en course ramène au maillot', () => {
    const r = rig();
    r.openThere();
    r.d.slot('frame');
    r.clear();
    r.d.sport('run');
    expect(r.calls).toContain('sport run');
    expect(r.calls).toContain('focus rider');
    expect(r.shown()).toMatchObject({ slot: 'jersey', page: 0 });
  });

  it('je la prends, la dernière : la caméra revient sur l’emplacement montré (le maillot), pas sur le cadre essayé', () => {
    const frame = PIECES.find((p) => p.slot === 'frame')!;
    const jersey = PIECES.find((p) => p.slot === 'jersey')!;
    const r = rig({ offer: [jersey, frame], chooseClears: true });
    r.openThere();
    r.d.choice();
    r.d.tryOn(frame.id);
    expect(r.calls).toContain('focus bike');
    r.clear();
    r.d.take(frame.id);
    expect(r.calls).toContain('focus rider');
    expect(r.shown()).toMatchObject({ mode: 'outfit', slot: 'jersey' });
  });

  it('le choix disparu ailleurs : la caméra revient sur l’emplacement montré', () => {
    const frame = PIECES.find((p) => p.slot === 'frame')!;
    const r = rig({ offer: [frame] });
    r.openThere();
    r.d.choice();
    r.d.tryOn(frame.id);
    r.setPending(false);
    r.clear();
    r.d.refresh();
    expect(r.calls).toContain('focus rider');
  });

  it('la tenue change ailleurs pendant un essai encore possible : l’essai se repeint sur la tenue enregistrée', () => {
    const r = rig();
    r.openThere();
    r.d.choice();
    const piece = OFFER[0]!;
    r.d.tryOn(piece.id);
    const other = { ...EMPTY_WARDROBE, outfit: { ...EMPTY_WARDROBE.outfit, helmet: HELMET.id } } as Wardrobe;
    r.setCurrent(other);
    r.d.refresh();
    expect(r.trial()).toEqual(kitsOf(tryOn(other, piece.id, 'bike')));
    expect(r.shown()).toMatchObject({ mode: 'choice', trying: piece.id });
  });

  it('refresh retire un essai devenu impossible', () => {
    const r = rig();
    r.openThere();
    r.d.choice();
    r.d.tryOn(OFFER[0]!.id);
    r.setPending(false);
    r.clear();
    r.d.refresh();
    expect(r.calls).toContain('trial off');
    expect(r.shown()).toMatchObject({ mode: 'outfit', trying: undefined });
  });

  it('ferme tout quand le départ commence', () => {
    const r = rig();
    r.openThere();
    r.d.choice();
    r.d.tryOn(OFFER[0]!.id);
    r.clear();
    r.d.close(); // ce que fait le kit au départ
    expect(r.calls).toEqual(['trial off', 'leave', 'focus room', 'spin 0', 'hide']);
  });

  it('ferme tout quand l’accueil se cache', () => {
    const r = rig();
    r.openThere();
    r.d.slot('frame');
    r.clear();
    r.d.close(); // ce que fait le kit quand l'accueil se cache
    expect(r.calls).toEqual(['leave', 'focus room', 'spin 0', 'hide']);
    expect(r.d.isOpen).toBe(false);
  });

  it('les pages avancent et reculent sans sortir des bornes', () => {
    const r = rig();
    r.openThere();
    r.d.page(-1);
    expect(r.shown().page).toBe(0);
  });

  it('le personnage change sans fermer', () => {
    const r = rig();
    r.openThere();
    r.d.figure('f');
    expect(r.calls).toContain('figure f');
    expect(r.d.isOpen).toBe(true);
  });
});

describe('GarageDressing : la boutique', () => {
  const open = () => {
    const r = rig();
    r.openThere();
    r.d.slot('bike');
    r.clear();
    return r;
  };

  it('toucher une pièce à vendre l’essaie sans rien acheter ni enregistrer', () => {
    const r = open();
    r.d.shop('velo-classique');
    expect(r.calls).toEqual(['trial on']);
    expect(r.trial()).toEqual(kitsOf(tryOn(EMPTY_WARDROBE, 'velo-classique', 'bike')));
    expect(r.shown()).toMatchObject({ trying: 'velo-classique', confirming: false });
  });

  it('le premier « Acheter » arme, le deuxième achète une fois', () => {
    const r = open();
    r.d.shop('velo-classique');
    r.clear();
    r.d.buy('velo-classique');
    expect(r.calls).toEqual([]);
    expect(r.shown().confirming).toBe(true);
    r.d.buy('velo-classique');
    r.d.buy('velo-classique'); // un toucher de trop
    expect(r.calls).toEqual(['buy velo-classique', 'trial off']);
    expect(r.shown()).toMatchObject({ trying: undefined, confirming: false });
  });

  it('sans assez de gouttes au moment de confirmer, rien n’est acheté', () => {
    const r = open();
    r.d.shop('velo-classique');
    r.d.buy('velo-classique');
    r.setBalance(10);
    r.clear();
    r.d.buy('velo-classique');
    expect(r.calls).toEqual([]);
    expect(r.shown().confirming).toBe(false);
  });

  it('toute autre action désarme la confirmation', () => {
    const actions: ((d: GarageDressing) => void)[] = [(d) => d.page(1), (d) => d.shop('velo-classique'), (d) => d.figure('f'), (d) => d.slot('bike')];
    for (const act of actions) {
      const r = open();
      r.d.shop('velo-classique');
      r.d.buy('velo-classique');
      act(r.d);
      expect(r.shown().confirming, String(act)).toBe(false);
    }
  });

  it('changer d’emplacement ou porter une autre pièce rend la tenue d’avant', () => {
    const actions: ((d: GarageDressing) => void)[] = [(d) => d.slot('saddle'), (d) => d.wear('bike', undefined), (d) => d.choice()];
    for (const act of actions) {
      const r = open();
      r.d.shop('velo-classique');
      r.clear();
      act(r.d);
      expect(r.calls, String(act)).toContain('trial off');
      expect(r.shown().trying).toBeUndefined();
    }
  });

  it('fermer rend la tenue d’avant ; un rafraîchissement garde l’essai d’une pièce encore à vendre', () => {
    const r = open();
    r.d.shop('velo-classique');
    r.clear();
    r.d.refresh();
    expect(r.calls).toContain('trial on');
    expect(r.shown().trying).toBe('velo-classique');
    r.clear();
    r.d.close();
    expect(r.calls).toContain('trial off');
  });

  it('une pièce qui n’est pas à vendre ne s’essaie ni ne s’achète', () => {
    const r = open();
    r.d.shop('gants-gris');
    r.d.buy('gants-gris');
    r.d.buy('velo-classique'); // pas à l’essai
    expect(r.calls).toEqual([]);
  });
});

describe('GarageDressing : le groupe des casques de chrono', () => {
  const opened = () => {
    const r = rig({ pending: false });
    r.d.open();
    r.d.slot('helmetmodel');
    r.d.group(true);
    return r;
  };

  it('s’ouvre en première page', () => {
    expect(opened().shown()).toMatchObject({ group: true, page: 0 });
  });

  it('se referme', () => {
    const r = opened();
    r.d.group(false);
    expect(r.shown()).toMatchObject({ group: false, page: 0 });
  });

  it.each([
    ['un autre volet', (d: GarageDressing) => d.slot('helmet')],
    ['le même emplacement', (d: GarageDressing) => d.slot('helmetmodel')],
    ['un autre sport', (d: GarageDressing) => d.sport('run')],
    ['la fermeture du vestiaire', (d: GarageDressing) => (d.close(), d.open())],
  ])('%s le referme', (_, act) => {
    const r = opened();
    act(r.d);
    expect(r.shown()).toMatchObject({ group: false });
  });
});

