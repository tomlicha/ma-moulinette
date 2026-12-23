import { describe, expect, it } from 'vitest';
import type { HrScale } from '../domain/hr/hr-zones';
import { GarageRiderSheet, type RiderSheetDeps, type RiderSheetState } from './garage-rider-sheet';

function setup(start: { sport?: 'bike' | 'run'; heart?: HrScale; bikeHeart?: HrScale; massLocked?: boolean } = {}) {
  const calls: string[] = [];
  const kept = { sport: start.sport ?? ('bike' as 'bike' | 'run'), ftp: 200, mass: 80, pace: 300, heart: { run: start.heart, bike: start.bikeHeart }, locked: !!start.massLocked };
  let shown: RiderSheetState | undefined;
  let imported: (() => void) | undefined;
  const deps: RiderSheetDeps = {
    values: {
      sport: () => kept.sport,
      chooseSport: (s) => void ((kept.sport = s), calls.push(`sport ${s}`)),
      ftpW: () => kept.ftp,
      massKg: () => kept.mass,
      massLocked: () => kept.locked,
      setFtp: (v) => void ((kept.ftp = v), calls.push(`ftp ${v}`)),
      setMass: (v) => void ((kept.mass = v), calls.push(`mass ${v}`)),
      paceSPerKm: () => kept.pace,
      setPace: (v) => void ((kept.pace = v), calls.push(`pace ${v}`)),
    },
    heart: {
      current: (sport) => kept.heart[sport],
      load: async () => void calls.push('load heart'),
      set: (sport, s) => void ((kept.heart[sport] = s), calls.push(`heart ${sport} ${s?.join(',') ?? 'none'}`)),
      import: (done) => void (imported = done),
    },
    stage: { dress: () => calls.push('dress'), leave: () => calls.push('leave') },
    view: { setFocus: (f) => calls.push(`focus ${f}`), setSpin: (d) => calls.push(`spin ${d}`) },
    panel: { show: (s) => void ((shown = s), calls.push('show')), hide: () => calls.push('hide') },
  };
  const sheet = new GarageRiderSheet(deps);
  /** Ce qui a été écrit : ni l'affichage, ni la scène. */
  const writes = () => calls.filter((c) => /^(ftp|mass|pace|heart|sport) /.test(c));
  return { sheet, calls, kept, writes, state: () => shown!, imported: () => imported!() };
}

describe('la fiche du coureur au garage', () => {
  it('ouvrir : il s’avance, le panneau se pose, puis la caméra cadre la part libre', () => {
    const { sheet, calls, state } = setup();
    sheet.open();
    expect(calls).toEqual(['dress', 'show', 'focus rider', 'load heart']);
    expect(sheet.isOpen).toBe(true);
    expect(state()).toMatchObject({ sport: 'bike', ftpW: 200, massKg: 80, paceSPerKm: 300, massLocked: false, heart: ['', '', '', ''], heartInvalid: false });
  });

  it('fermer rend la place, la caméra et la rotation', () => {
    const { sheet, calls } = setup();
    sheet.open();
    sheet.spin(20);
    calls.length = 0;
    sheet.close();
    sheet.close();
    expect(calls).toEqual(['leave', 'focus room', 'spin 0', 'hide']);
  });

  it('glisser le tourne, seulement tant qu’elle est ouverte', () => {
    const { sheet, calls } = setup();
    sheet.spin(10);
    expect(calls).toEqual([]);
    sheet.open();
    sheet.spin(10);
    sheet.spin(5);
    expect(calls.at(-1)).toBe('spin 15');
  });

  it('une valeur hors bornes est ramenée, une saisie illisible garde l’ancienne et réaffiche', () => {
    const { sheet, calls, writes, state } = setup();
    sheet.open();
    sheet.ftp(9999);
    expect(state().ftpW).toBeLessThan(9999);
    const ftp = state().ftpW;
    calls.length = 0;
    sheet.ftp(Number.NaN);
    expect(writes()).toEqual([]);
    expect(calls).toEqual(['show']);
    expect(state().ftpW).toBe(ftp);
  });

  it('les boutons − et + bougent d’un pas', () => {
    const { sheet, writes } = setup();
    sheet.open();
    sheet.stepFtp(1);
    sheet.stepMass(-1);
    expect(writes()).toEqual(['ftp 201', 'mass 79']);
  });

  it('la masse figée pendant une sortie ne change pas', () => {
    const { sheet, writes, state } = setup({ massLocked: true });
    sheet.open();
    sheet.mass(70);
    sheet.stepMass(1);
    expect(writes()).toEqual([]);
    expect(state()).toMatchObject({ massKg: 80, massLocked: true });
  });

  it('l’allure : par pas de 5 s, ou saisie ; illisible, elle ne change pas', () => {
    const { sheet, writes, state } = setup();
    sheet.open();
    sheet.stepPace(-1); // plus rapide
    sheet.pace('4:30');
    sheet.pace('abc');
    expect(writes()).toEqual(['pace 295', 'pace 270']);
    expect(state().paceSPerKm).toBe(270);
  });

  it('cardio : rien d’écrit tant que l’échelle est incomplète ou désordonnée', () => {
    const { sheet, writes, state } = setup({ sport: 'run' });
    sheet.open();
    sheet.heartCeiling(0, '142');
    sheet.heartCeiling(1, '140');
    expect(writes()).toEqual([]);
    expect(state().heartInvalid).toBe(true);
    sheet.heartCeiling(1, '156');
    sheet.heartCeiling(2, '170');
    sheet.heartCeiling(3, '182');
    expect(writes()).toEqual(['heart run 142,156,170,182']);
    expect(state().heartInvalid).toBe(false);
  });

  it('cardio tout effacé : les zones de course partent', () => {
    const { sheet, writes } = setup({ sport: 'run', heart: [142] });
    sheet.open();
    sheet.heartCeiling(0, '');
    expect(writes()).toEqual(['heart run none']);
  });

  it('cardio sans changement : leur provenance reste (rien n’est écrit)', () => {
    const { sheet, writes } = setup({ sport: 'run', heart: [142, 156] });
    sheet.open();
    sheet.heartCeiling(1, '156');
    expect(writes()).toEqual([]);
  });

  it('une saisie incomplète est abandonnée à la réouverture', () => {
    const { sheet, state } = setup({ sport: 'run', heart: [142, 156, 170, 182] });
    sheet.open();
    sheet.heartCeiling(1, '');
    sheet.close();
    sheet.open();
    expect(state()).toMatchObject({ heart: ['142', '156', '170', '182'], heartInvalid: false });
  });

  it('changé ailleurs : les valeurs suivent, sans écraser une saisie cardio en cours', () => {
    const { sheet, kept, state } = setup({ sport: 'run', heart: [142, 156] });
    sheet.open();
    kept.ftp = 250;
    kept.heart.run = [130, 150];
    sheet.refresh();
    expect(state()).toMatchObject({ ftpW: 250, heart: ['130', '150'] });
    sheet.heartCeiling(1, '1');
    kept.heart.run = [120, 140];
    sheet.refresh();
    expect(state().heart).toEqual(['130', '1']);
  });

  it('l’onglet Course change le sport et montre ses zones', async () => {
    const { sheet, calls, kept, state } = setup();
    sheet.open();
    kept.heart.run = [140, 160];
    sheet.sport('run');
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toContain('sport run');
    expect(calls).toContain('load heart');
    expect(state()).toMatchObject({ sport: 'run', heart: ['140', '160'] });
  });

  it('à vélo : la saisie cardio s’enregistre pour le vélo, celles de course restent', () => {
    const { sheet, writes, kept } = setup({ heart: [142] });
    sheet.open();
    for (const [i, v] of ['120', '135', '150', '165'].entries()) sheet.heartCeiling(i, v);
    expect(writes()).toEqual(['heart bike 120,135,150,165']);
    expect(kept.heart.run).toEqual([142]);
  });

  it('chaque onglet montre ses zones, et garde sa saisie en cours', () => {
    const { sheet, state } = setup({ heart: [150, 165], bikeHeart: [130, 145] });
    sheet.open();
    expect(state().heart).toEqual(['130', '145']);
    sheet.heartCeiling(1, '1');
    sheet.sport('run');
    expect(state()).toMatchObject({ heart: ['150', '165'], heartInvalid: false });
    sheet.sport('bike');
    expect(state()).toMatchObject({ heart: ['130', '1'], heartInvalid: true });
  });

  it('les zones chargées après l’ouverture apparaissent, à vélo aussi', async () => {
    const { sheet, state, kept } = setup();
    sheet.open();
    kept.heart.bike = [128, 148];
    await Promise.resolve();
    await Promise.resolve();
    expect(state().heart).toEqual(['128', '148']);
  });

  it('après un import, les zones importées remplacent une saisie en cours', () => {
    const { sheet, kept, state, imported } = setup({ sport: 'run' });
    sheet.open();
    sheet.heartCeiling(0, '1');
    sheet.importHeart();
    kept.heart.run = [120, 140, 160];
    imported();
    expect(state()).toMatchObject({ heart: ['120', '140', '160'], heartInvalid: false });
  });
});
