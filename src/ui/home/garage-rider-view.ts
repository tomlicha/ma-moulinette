import { tr } from '../../shared/i18n/tr';
import './garage-rider.css';
import type { GarageRiderSheet, RiderSheetState } from '../../app/garage-rider-sheet';
import { FTP_LIMITS, MASS_LIMITS } from '../../domain/sim/rider-limits';
import type { setupWheel } from '../shared/wheel-picker';
import { riderPanel, type RiderPanel } from './garage-rider-model';

/** Les gestes que le panneau signale. */
export type RiderSheetSignals = Pick<GarageRiderSheet, 'sport' | 'mass' | 'stepMass' | 'ftp' | 'stepFtp' | 'pace' | 'stepPace' | 'heartCeiling' | 'importHeart'>;

/** La colonne cardio d'un sport : ses plafonds, le refus d'une saisie, l'import. */
const heartColumn = (heart: string, error: string) => `
  <section aria-label="${tr('Zones cardiaques')}">
    <span class="gr-label">${tr('Fréquence cardiaque')}</span>
    <ul class="gr-rows gr-heart" data-r="${heart}"></ul>
    <p class="gr-error" data-r="${error}" role="alert"></p>
    <button type="button" class="secondary gr-import">${tr('Importer…')}</button>
  </section>`;

const stepper = (key: string, label: string, unit: string, minus: string, plus: string, mode = 'numeric') => `
  <div class="rider-stepper">
    <button type="button" data-step="${key}" data-dir="-1" aria-label="${minus}">−</button>
    <div class="rider-stepper-val"><input type="text" data-r="${key}" inputmode="${mode}" autocomplete="off" spellcheck="false" aria-label="${label}"><span>${unit}</span></div>
    <button type="button" data-step="${key}" data-dir="1" aria-label="${plus}">+</button>
  </div>`;

// Gabarit statique : les valeurs sont posées ensuite (textContent et value).
const TEMPLATE = `
<div class="gr-top">
  <div class="gw-switch" role="group" aria-label="${tr('Sport de la fiche')}" data-r="sports">
    <button type="button" data-sport="bike">${tr('Vélo')}</button><button type="button" data-sport="run">${tr('Course')}</button>
  </div>
  <p class="gr-wkg" data-r="wkgLine"><b data-r="wkg"></b> ${tr('W/kg')}</p>
</div>
<div class="gr-pane" data-pane="bike">
  <div class="gr-fields">
    <div class="rider-field"><span class="gr-label">${tr('Masse (coureur + vélo)')}</span>${stepper('mass', tr('Masse en kilogrammes'), 'kg', tr('Masse moins 1 kg'), tr('Masse plus 1 kg'))}</div>
    <div class="rider-field"><span class="gr-label">${tr('FTP')}</span>${stepper('ftp', tr('FTP en watts'), 'W', tr('FTP moins 1 W'), tr('FTP plus 1 W'))}</div>
  </div>
  <p class="note" data-r="massNote" hidden>${tr('La masse est figée pendant la sortie.')}</p>
  <div class="gr-columns">
    <section aria-label="${tr('Zones de puissance')}">
      <span class="gr-label">${tr('Puissance')}</span>
      <ul class="gr-zones" data-r="power"></ul>
    </section>${heartColumn('bikeHeart', 'bikeError')}
  </div>
</div>
<div class="gr-pane" data-pane="run"><div class="gr-columns">
  <section aria-label="${tr('Zones d’allure')}">
    <span class="gr-label">${tr('Allure au seuil')}</span>
    ${stepper('pace', tr('Allure au seuil, minutes et secondes par kilomètre'), '/km', tr('Seuil plus lent'), tr('Seuil plus rapide'), 'decimal')}
    <ul class="gr-rows" data-r="paceZones"></ul>
  </section>
  ${heartColumn('heart', 'error')}
</div></div>`;

/**
 * Le panneau de la fiche du coureur au garage : une Vue, elle affiche l'état et signale les gestes, sans règle. Le DOM
 * est construit une fois ; les valeurs s'y mettent à jour, sans réécrire un champ en cours de saisie.
 */
export class GarageRiderView {
  private state: RiderSheetState | undefined;
  /** Ce qu'on a écrit dans chaque champ : une valeur différente est une saisie en cours. */
  private readonly written = new WeakMap<HTMLInputElement, string>();
  private committing: HTMLInputElement | undefined;

  constructor(
    private readonly host: HTMLElement,
    private readonly kicker: HTMLElement,
    private readonly signals: RiderSheetSignals,
    private readonly wheel: Pick<ReturnType<typeof setupWheel>, 'open'>,
    /** Écran tactile : roulette pour la masse et la FTP, au lieu du clavier. */
    private readonly touch: () => boolean = () => matchMedia('(pointer: coarse)').matches,
  ) {
    host.innerHTML = TEMPLATE;
    this.listen();
  }

  render(s: RiderSheetState): void {
    this.state = s;
    const p = riderPanel(s);
    this.kicker.textContent = p.kicker;
    const sports = this.el('sports');
    sports.dataset.on = s.sport === 'run' ? '1' : '0';
    for (const b of sports.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.sport === s.sport));
    this.el('wkgLine').hidden = s.sport !== 'bike';
    this.el('wkg').textContent = p.wkg;
    for (const pane of this.host.querySelectorAll<HTMLElement>('[data-pane]')) pane.hidden = pane.dataset.pane !== s.sport;
    this.renderBike(s, p);
    this.renderRun(p);
    // Seule la colonne du sport montré reçoit ses plafonds : l'autre garde les siens jusqu'à son tour.
    if (s.sport === 'bike') this.renderHeart('bikeHeart', 'bikeError', p);
    else this.renderHeart('heart', 'error', p);
  }

  private renderBike(s: RiderSheetState, p: RiderPanel): void {
    const touch = this.touch();
    for (const key of ['mass', 'ftp'] as const) {
      const input = this.input(key);
      input.readOnly = touch;
      input.inputMode = touch ? 'none' : 'numeric';
      this.write(input, String(key === 'mass' ? s.massKg : s.ftpW));
    }
    this.input('mass').disabled = s.massLocked;
    for (const b of this.host.querySelectorAll<HTMLButtonElement>('[data-step="mass"]')) b.disabled = s.massLocked;
    this.el('massNote').hidden = !s.massLocked;
    this.rows('power', p.power.length, () => '<li><span></span><b></b></li>').forEach((li, i) => {
      const z = p.power[i]!;
      li.dataset.zone = z.id;
      li.style.setProperty('--share', `${Math.round(z.share * 100)}%`);
      li.children[0]!.textContent = z.label;
      li.children[1]!.textContent = z.range;
    });
  }

  private renderRun(p: RiderPanel): void {
    this.write(this.input('pace'), p.pace.text);
    this.rows('paceZones', p.pace.zones.length, () => '<li><span></span><b></b></li>').forEach((li, i) => {
      const z = p.pace.zones[i]!;
      li.dataset.zone = z.id;
      li.children[0]!.textContent = z.label;
      li.children[1]!.textContent = z.range;
    });
  }

  private renderHeart(list: string, error: string, p: RiderPanel): void {
    const last = p.heart.length - 1;
    this.rows(list, p.heart.length, (i) =>
      i < last
        ? `<li><span>Z${i + 1} <em></em></span><b><input type="text" data-ceiling="${i}" inputmode="numeric" maxlength="3" autocomplete="off" aria-label="${tr('Plafond de la zone {zone}, en battements par minute', { zone: i + 1 })}"> bpm</b></li>`
        : `<li><span>Z${i + 1}</span><b><em></em> ${tr('bpm et plus')}</b></li>`,
    ).forEach((li, i) => {
      const row = p.heart[i]!;
      li.dataset.zone = `z${row.n}`;
      const input = li.querySelector('input');
      li.querySelector('em')!.textContent = input ? (row.from ? tr('{from} à', { from: row.from }) : tr('jusqu’à')) : row.from;
      if (input) this.write(input, row.value ?? '');
    });
    this.el(error).textContent = p.heartError;
  }

  private listen(): void {
    for (const b of this.el('sports').querySelectorAll('button')) b.addEventListener('click', () => this.signals.sport(b.dataset.sport as 'bike' | 'run'));
    for (const key of ['mass', 'ftp'] as const) {
      const input = this.input(key);
      input.addEventListener('click', () => this.touch() && this.openWheel(key));
      input.addEventListener('focus', () => !this.touch() && input.select());
      input.addEventListener('change', () => this.commit(input, () => this.signals[key](Number(input.value.replace(',', '.') || Number.NaN))));
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') input.blur();
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          this.commit(input, () => this.signals[key === 'mass' ? 'stepMass' : 'stepFtp'](e.key === 'ArrowUp' ? 1 : -1));
        }
      });
    }
    const pace = this.input('pace');
    pace.addEventListener('change', () => this.commit(pace, () => this.signals.pace(pace.value)));
    pace.addEventListener('keydown', (e) => e.key === 'Enter' && pace.blur());
    for (const b of this.host.querySelectorAll<HTMLButtonElement>('[data-step]')) {
      const dir = Number(b.dataset.dir) as -1 | 1;
      b.addEventListener('click', () => {
        if (b.dataset.step === 'mass') this.signals.stepMass(dir);
        else if (b.dataset.step === 'ftp') this.signals.stepFtp(dir);
        // « − » ralentit le seuil, « + » l'accélère (comme la fenêtre « Zones de course »).
        else this.signals.stepPace(dir === 1 ? -1 : 1);
      });
    }
    for (const key of ['bikeHeart', 'heart']) {
      this.el(key).addEventListener('input', (e) => {
        const input = e.target as HTMLInputElement;
        this.signals.heartCeiling(Number(input.dataset.ceiling), input.value);
      });
    }
    for (const b of this.host.querySelectorAll('.gr-import')) b.addEventListener('click', () => this.signals.importHeart());
  }

  private openWheel(key: 'mass' | 'ftp'): void {
    const s = this.state;
    if (!s || (key === 'mass' && s.massLocked)) return;
    const mass = key === 'mass';
    this.wheel.open({
      title: mass ? tr('Masse') : 'FTP',
      unit: mass ? 'kg' : 'W',
      ...(mass ? MASS_LIMITS : FTP_LIMITS),
      step: 1,
      value: mass ? s.massKg : s.ftpW,
      digits: !mass,
      onPick: (v) => this.signals[key](v),
    });
  }

  /** Une saisie validée : le champ reprend la valeur gardée, même s'il a encore le focus. */
  private commit(input: HTMLInputElement, send: () => void): void {
    this.committing = input;
    send();
    this.committing = undefined;
  }

  private write(input: HTMLInputElement, value: string): void {
    const typing = input !== this.committing && document.activeElement === input && input.value !== this.written.get(input);
    if (typing) return;
    if (input.value !== value) input.value = value;
    this.written.set(input, value);
  }

  /** Les lignes d'une liste, reconstruites seulement quand leur nombre change. */
  private rows(key: string, count: number, html: (i: number) => string): HTMLLIElement[] {
    const list = this.el(key);
    if (list.childElementCount !== count) list.innerHTML = Array.from({ length: count }, (_, i) => html(i)).join('');
    return [...list.children] as HTMLLIElement[];
  }

  private el(key: string): HTMLElement {
    return this.host.querySelector<HTMLElement>(`[data-r="${key}"]`)!;
  }

  private input(key: 'mass' | 'ftp' | 'pace'): HTMLInputElement {
    return this.el(key) as HTMLInputElement;
  }
}
