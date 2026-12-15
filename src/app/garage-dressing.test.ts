import { describe, expect, it } from 'vitest';
import type { ClosetContent } from '../domain/progress/wardrobe/closet-content';
import { PIECES } from '../domain/progress/wardrobe/pieces';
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
  const content = (): ClosetContent => ({
    level: { level: 2, total: 0, into: 0, span: 1 } as unknown as ClosetContent['level'],
    owned: PIECES.filter((p) => p.from === 'base'),
    sport,
    outfit: {},
    figure: 'm',
    pending: pending ? { count: 1, level: 2, offer: opts.offer ?? OFFER } : undefined,
    challenges: [],
  });
  const deps: DressingDeps = {
    closet: {
      content,
      current: (): Wardrobe => current,
      wear: (slot, id) => calls.push(`wear ${slot} ${id}`),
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
  const openThere = () => {
    d.open();
    d.arrived();
  };
  return {
    d,
    openThere,
    calls,
    shown: () => shown!,
    trial: () => trial,
    setCurrent: (w: Wardrobe) => {
      current = w;
    },
    setPending: (v: boolean) => {
      pending = v;
    },
    clear: () => calls.splice(0),
  };
}

describe('GarageDressing', () => {
  it('ouvre : il s’avance, la caméra vient à lui, le panneau montre le maillot', () => {
    const r = rig();
    r.d.open();
    expect(r.d.isOpen).toBe(true);
    expect(r.calls).toEqual(['dress']); // la caméra attend qu'il soit là
    expect(r.shown()).toMatchObject({ mode: 'outfit', slot: 'jersey', page: 0, trying: undefined });
    r.d.arrived();
    expect(r.calls).toEqual(['dress', 'focus rider']);
    r.d.arrived(); // une seule fois
    expect(r.calls).toEqual(['dress', 'focus rider']);
  });

  it('un emplacement du vélo touché avant qu’il arrive : la caméra va au vélo et y reste', () => {
    const r = rig();
    r.d.open();
    r.d.slot('frame');
    r.d.arrived();
    expect(r.calls.filter((c) => c.startsWith('focus'))).toEqual(['focus bike']);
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
