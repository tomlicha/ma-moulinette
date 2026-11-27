import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { classify } from '../infra/telemetry/log-buffer';
import { CogDiagnostics, CLICK_REPORT_MS, FIRST_REPORT_MS, NO_GRADE_MS, NO_PRESS_MS, type CogConditions } from './cog-diagnostics';

function setup(over: Partial<CogConditions> = {}, enabled = true) {
  const gearing = { enabled, gear: 12, virtualRatio: 2.4, realRatio: 34 / 14 };
  const conditions: CogConditions = { rideActive: true, trainerConnected: true, canSimulate: true, erg: false, trainerGears: false, ...over };
  const lines: { msg: string; level: string }[] = [];
  const flushes: string[] = [];
  const cog = new CogDiagnostics({
    gearing: () => gearing,
    conditions: () => conditions,
    // Le niveau effectif, comme le tampon des rapports le décide.
    log: (msg, level) => lines.push({ msg, level: level ?? classify(msg) }),
    flush: (r) => flushes.push(r),
    after: (ms, fn) => {
      const t = setTimeout(fn, ms);
      return () => clearTimeout(t);
    },
    now: () => Date.now(),
  });
  const errors = () => lines.filter((l) => l.level === 'error').map((l) => l.msg);
  return { cog, gearing, conditions, lines, errors, flushes };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('CogDiagnostics', () => {
  it('signale un changement qui n’atteint pas le trainer', () => {
    const { cog, errors } = setup();
    cog.shifted(13);
    vi.advanceTimersByTime(NO_GRADE_MS);
    expect(errors()).toEqual(['Cog : changement de vitesse sans pente envoyée au trainer en 5 s']);
  });

  it('note la pente avant et après, sans erreur quand elle part', () => {
    const { cog, lines, errors } = setup();
    cog.gradeSent({ gradePct: 0.4 });
    cog.shifted(13);
    cog.gradeSent({ gradePct: 0.7 });
    vi.advanceTimersByTime(NO_GRADE_MS);
    expect(lines.map((l) => l.msg)).toContain('Cog : vitesse 13, pente 0.4 → 0.7 %');
    expect(errors()).toEqual([]);
  });

  it('distingue ce qui est normal (hors sortie, ERG) d’une panne (pas de simulation)', () => {
    expect(setupAndShift({ rideActive: false }).errors()).toEqual([]);
    expect(setupAndShift({ erg: true }).errors()).toEqual([]);
    expect(setupAndShift({ canSimulate: false }).errors()).toEqual(['Cog : changement sans effet, le trainer ne simule pas de pente']);
  });

  it('envoie un bilan après une minute, puis à la fin de la sortie', () => {
    const { cog, lines, flushes } = setup();
    cog.rideStarted();
    cog.shifted(13);
    cog.gradeSent({ gradePct: 1 });
    cog.shifted(14);
    cog.gradeSent({ gradePct: 1.5 });
    vi.advanceTimersByTime(FIRST_REPORT_MS);
    cog.rideStopped();
    expect(flushes).toEqual(['cog', 'cog']);
    expect(lines.at(-1)!.msg).toBe(
      'Cog : bilan, 2 changement(s) (vitesses 13 à 14), 2 pente(s) envoyée(s) de 1.0 à 1.5 %, braquet simulé par la pente, 0 appui(s) de manette',
    );
  });

  it('fait le bilan d’une sortie sans aucun changement : le cycliste n’a pas trouvé les boutons', () => {
    const { cog, lines, flushes } = setup();
    cog.rideStarted();
    cog.rideStopped();
    expect(lines.at(-1)!.msg).toMatch(/0 changement\(s\)/);
    expect(flushes).toEqual(['cog']);
  });

  it('ne dit rien d’une sortie sans Cog', () => {
    const { cog, lines, flushes } = setup({}, false);
    cog.rideStarted();
    cog.gradeSent({ gradePct: 2 });
    cog.rideStopped();
    expect(lines).toEqual([]);
    expect(flushes).toEqual([]);
    expect(cog.snapshot()).toBeUndefined();
  });

  it('signale une manette muette, et envoie son journal', () => {
    const { cog, errors, flushes } = setup();
    cog.clickConnected();
    vi.advanceTimersByTime(CLICK_REPORT_MS);
    expect(flushes).toEqual(['zwift-click']);
    vi.advanceTimersByTime(NO_PRESS_MS);
    expect(errors()).toEqual(['Cog : manette connectée, aucun appui reçu en 60 s']);
  });

  it('ne la dit pas muette dès qu’un appui arrive', () => {
    const { cog, errors } = setup();
    cog.clickConnected();
    cog.clickPressed();
    vi.advanceTimersByTime(NO_PRESS_MS);
    expect(errors()).toEqual([]);
  });

  it('signale un appui avec les vitesses coupées', () => {
    const { cog, errors } = setup({}, false);
    cog.clickPressed();
    cog.clickPressed();
    expect(errors()).toHaveLength(1);
  });

  it('signale une manette qui décroche à répétition', () => {
    const { cog, errors } = setup();
    cog.clickLost();
    cog.clickLost();
    expect(errors()).toEqual([]);
    cog.clickLost();
    expect(errors()).toEqual(['Cog : manette coupée 3 fois en peu de temps (v2 verrouillée par Zwift ?)']);
  });

  it('envoie le journal quand le sélecteur de manette est fermé sans choix', () => {
    const { cog, flushes } = setup();
    cog.clickNotChosen();
    expect(flushes).toEqual(['click-not-chosen']);
  });
});

function setupAndShift(over: Partial<CogConditions>) {
  const s = setup(over);
  s.cog.shifted(13);
  vi.advanceTimersByTime(NO_GRADE_MS);
  return s;
}
