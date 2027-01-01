import { tr } from '../../shared/i18n/tr';
import type { EditorSession } from '../../app/editor-session';
import type { EditorBlock } from '../../domain/workout/blocks';
import { blockRanges, canRunDistance, nudgeDuration, partDistance, setPartByDistance, setPartDistance, type BlockPart } from '../../domain/workout/block-ops';
import { profilePeakW } from '../../domain/workout/profile';
import { DISTANCE_STEP_M, formatDistance, type IntensityScale } from '../../domain/workout/scale';
import { formatDuration, parseDuration } from '../shared/duration';
import { DURATION_STEP_S } from './constants';
import { byId, el, pct } from './dom';

type PowerField = 'onPower' | 'offPower' | 'power' | 'powerTo' | 'from' | 'to';

/** Ce que la saisie règle : une puissance (ou une allure), une durée ou une distance, une cadence, ou les répétitions. */
interface EditSpec {
  title: string;
  power?: PowerField;
  /** Seconde puissance réglée dans la même saisie (début et fin d'une montée, sur un bloc trop étroit pour deux capsules). */
  power2?: PowerField;
  dur?: BlockPart;
  cad?: 'on' | 'off';
  reps?: boolean;
}

const clampPower = (v: number) => Math.min(3, Math.max(0.05, Math.round(v * 100) / 100));
type Fields = Record<string, number | undefined>;

export interface PhoneControlsContext {
  session: EditorSession;
  /** Pas d'un + / − de puissance ou d'allure, en fraction (5 % à vélo, 1 % en course). */
  powerStep: () => number;
  /** Le profil, sur lequel les commandes sont posées. */
  plot: HTMLElement;
  /** Le calque des commandes posées sur le bloc sélectionné. */
  overlay: HTMLElement;
  /** Téléphone en paysage : les seules fois où ces commandes existent. */
  phone: MediaQueryList;
  /** Ouvre un panneau (`edit` : la saisie d'une valeur) ou les ferme tous. */
  setPanel: (panel?: string) => void;
}

/**
 * Téléphone en paysage : les commandes du bloc sélectionné sont dessinées sur le profil (un pas + / − par puissance,
 * une pastille de durée, un badge de répétitions), et toucher une valeur ouvre la saisie d'un chiffre exact.
 * Ailleurs, l'inspecteur sous le profil porte les mêmes réglages.
 *
 * En course à pied, les puissances deviennent des allures (« 4:46 », part de l'allure au seuil), et un palier, l'effort
 * ou la récupération d'un intervalle peuvent se courir à la distance : la pastille dit alors « 1 000 m » et avance de 100 m.
 */
export class PhoneBlockControls {
  private readonly pop = byId<HTMLFormElement>('ed-pop');
  private spec: EditSpec | undefined;
  /** Dans la saisie : la partie se court à la distance (course à pied). */
  private byDistance = false;

  constructor(private readonly c: PhoneControlsContext) {
    const popIn = (id: string) => this.input(id);
    // Pourcentage et valeur réelle (watts ou allure) se suivent : on tape l'un ou l'autre.
    popIn('pop-pct').addEventListener('input', () => this.followPct('pop-pct', 'pop-w'));
    popIn('pop-w').addEventListener('input', () => this.followValue('pop-w', 'pop-pct'));
    popIn('pop-pct2').addEventListener('input', () => this.followPct('pop-pct2', 'pop-w2'));
    popIn('pop-w2').addEventListener('input', () => this.followValue('pop-w2', 'pop-pct2'));
    byId('pop-u-time').addEventListener('click', () => this.showUnit(false));
    byId('pop-u-dist').addEventListener('click', () => this.showUnit(true));
    this.pop.addEventListener('submit', (e) => {
      e.preventDefault();
      this.submit();
    });
    c.overlay.addEventListener('click', (e) => e.stopPropagation());
    new ResizeObserver(() => this.render()).observe(c.plot);
    c.phone.addEventListener('change', () => {
      c.setPanel();
      this.render();
    });
  }

  private get scale(): IntensityScale {
    return this.c.session.scale();
  }

  private get thresholdPace(): number {
    return this.scale.thresholdPaceSPerKm ?? 300;
  }

  private input(id: string) {
    return byId<HTMLInputElement>(id);
  }

  private followPct(pctId: string, valueId: string) {
    const v = Number(this.input(pctId).value);
    if (v > 0) this.input(valueId).value = this.scale.short(v / 100);
  }

  private followValue(valueId: string, pctId: string) {
    const f = this.scale.parse(this.input(valueId).value);
    if (f !== undefined && f > 0) this.input(pctId).value = String(Math.round(f * 100));
  }

  private partSeconds(b: EditorBlock, part: BlockPart): number {
    const r = b as unknown as Fields;
    return (part === 'on' ? r.onS : part === 'off' ? r.offS : r.durationS) ?? 0;
  }

  /** Saisie : la partie se court au temps ou à la distance (course à pied) ; le champ montré part de sa valeur d'aujourd'hui. */
  private showUnit(byDistance: boolean) {
    this.byDistance = byDistance;
    byId('pop-u-time').setAttribute('aria-pressed', String(!byDistance));
    byId('pop-u-dist').setAttribute('aria-pressed', String(byDistance));
    byId('pop-g-dur').hidden = byDistance;
    byId('pop-g-dist').hidden = !byDistance;
    const b = this.c.session.draft?.blocks[this.c.session.selected];
    const part = this.spec?.dur;
    if (!b || !part) return;
    const other = setPartByDistance(b, part, byDistance, this.thresholdPace);
    if (byDistance) this.input('pop-dist').value = String(partDistance(other, part) ?? '');
    else this.input('pop-dur').value = formatDuration(this.partSeconds(other, part));
  }

  private openEdit(spec: EditSpec) {
    const { session } = this.c;
    const sc = this.scale;
    const run = sc.sport === 'run';
    const popIn = (id: string) => this.input(id);
    const block = session.draft?.blocks[session.selected];
    if (!session.draft || session.draft.readOnly || !block) return;
    const b = block as unknown as Fields;
    this.spec = spec;
    byId('pop-title').textContent = spec.title;
    byId('pop-g-power').hidden = !spec.power;
    byId('pop-g-power2').hidden = !spec.power2;
    byId('pop-l-power').textContent = spec.power2 ? tr('Début') : run ? tr('Allure') : tr('Puissance');
    for (const id of ['pop-u-w', 'pop-u-w2']) byId(id).textContent = sc.unit;
    popIn('pop-w').setAttribute('aria-label', run ? tr('Allure, en minutes par kilomètre') : tr('Puissance en watts'));
    popIn('pop-w2').setAttribute('aria-label', run ? tr('Allure de fin, en minutes par kilomètre') : tr('Puissance de fin en watts'));
    popIn('pop-pct').setAttribute('aria-label', tr('{n} en % {ofRef}', { n: run ? tr('Allure') : tr('Puissance'), ofRef: sc.ofRef }));
    popIn('pop-pct2').setAttribute('aria-label', tr('{n} de fin en % {ofRef}', { n: run ? tr('Allure') : tr('Puissance'), ofRef: sc.ofRef }));
    for (const id of ['pop-w', 'pop-w2']) popIn(id).inputMode = run ? 'text' : 'numeric';
    byId('pop-g-unit').hidden = !(run && spec.dur && canRunDistance(block));
    byId('pop-g-cad').hidden = !spec.cad || run; // pas de cadence cible en course
    byId('pop-g-rep').hidden = !spec.reps;
    if (spec.power) {
      const v = b[spec.power] ?? 0;
      popIn('pop-pct').value = String(pct(v));
      popIn('pop-w').value = sc.short(v);
    }
    if (spec.power2) {
      const v = b[spec.power2] ?? 0;
      popIn('pop-pct2').value = String(pct(v));
      popIn('pop-w2').value = sc.short(v);
    }
    const dist = spec.dur ? partDistance(block, spec.dur) : undefined;
    this.byDistance = dist !== undefined;
    byId('pop-g-dur').hidden = !spec.dur || this.byDistance;
    byId('pop-g-dist').hidden = !spec.dur || !this.byDistance;
    byId('pop-u-time').setAttribute('aria-pressed', String(!this.byDistance));
    byId('pop-u-dist').setAttribute('aria-pressed', String(this.byDistance));
    if (spec.dur) {
      popIn('pop-dur').value = formatDuration(this.partSeconds(block, spec.dur));
      popIn('pop-dist').value = dist === undefined ? '' : String(dist);
    }
    if (spec.cad) popIn('pop-cad').value = String((spec.cad === 'on' ? b.cadenceRpm : b.restCadenceRpm) ?? '');
    if (spec.reps) popIn('pop-rep').value = String(b.repeat ?? 1);
    for (const i of this.pop.querySelectorAll('input')) i.classList.remove('invalid');
    this.c.setPanel('edit');
    const first = this.pop.querySelector<HTMLInputElement>('.pop-g:not([hidden]) input');
    first?.focus();
    first?.select();
  }

  private submit() {
    const { session } = this.c;
    const popIn = (id: string) => this.input(id);
    const spec = this.spec;
    if (!spec || !session.draft) return;
    const run = this.scale.sport === 'run';
    let ok = true;
    const check = (input: HTMLInputElement, valid: boolean) => {
      input.classList.toggle('invalid', !valid);
      if (!valid) ok = false;
    };
    const out: { pct?: number; pct2?: number; dur?: number; dist?: number; cad?: number | null; reps?: number } = {};
    if (spec.power) {
      const t = popIn('pop-pct').value.trim();
      const v = Number(t);
      check(popIn('pop-pct'), t !== '' && v > 0 && v <= 300);
      out.pct = v;
    }
    if (spec.power2) {
      const t = popIn('pop-pct2').value.trim();
      const v = Number(t);
      check(popIn('pop-pct2'), t !== '' && v > 0 && v <= 300);
      out.pct2 = v;
    }
    if (spec.dur && !this.byDistance) {
      const v = parseDuration(popIn('pop-dur').value);
      check(popIn('pop-dur'), v !== undefined && v >= 1);
      out.dur = v;
    }
    if (spec.dur && this.byDistance) {
      const v = Math.round(Number(popIn('pop-dist').value.trim().replace(/\s/g, '')));
      check(popIn('pop-dist'), v >= 50 && v <= 100_000);
      out.dist = v;
    }
    if (spec.cad && !run) {
      const t = popIn('pop-cad').value.trim();
      const v = Math.round(Number(t));
      check(popIn('pop-cad'), t === '' || (v >= 30 && v <= 200));
      out.cad = t === '' ? null : v;
    }
    if (spec.reps) {
      const v = Number(popIn('pop-rep').value);
      check(popIn('pop-rep'), Number.isInteger(v) && v >= 1 && v <= 50);
      out.reps = v;
    }
    if (!ok) return;
    const pace = this.thresholdPace;
    // Une seule entrée d'historique pour toute la saisie.
    session.updateSelected((b) => {
      let next: EditorBlock = { ...b };
      if (spec.dur && run && canRunDistance(next)) next = setPartByDistance(next, spec.dur, this.byDistance, pace);
      if (spec.dur && out.dist !== undefined) next = setPartDistance(next, spec.dur, out.dist);
      const c = { ...next } as unknown as Fields;
      if (spec.power && out.pct !== undefined) c[spec.power] = clampPower(out.pct / 100);
      if (spec.power2 && out.pct2 !== undefined) c[spec.power2] = clampPower(out.pct2 / 100);
      if (spec.dur && out.dur !== undefined) c[spec.dur === 'on' ? 'onS' : spec.dur === 'off' ? 'offS' : 'durationS'] = out.dur;
      if (spec.cad && !run) {
        const key = spec.cad === 'on' ? 'cadenceRpm' : 'restCadenceRpm';
        if (out.cad) c[key] = out.cad;
        else delete c[key];
      }
      if (spec.reps && out.reps !== undefined) c.repeat = out.reps;
      return c as unknown as EditorBlock;
    });
    this.c.setPanel();
  }

  /** Ajuste d'un pas la puissance d'un champ du bloc sélectionné (même historique que l'inspecteur). */
  private bump(field: PowerField, d: number) {
    const { session } = this.c;
    const b = session.draft?.blocks[session.selected] as unknown as Record<string, number> | undefined;
    const current = b?.[field];
    if (!session.draft || session.draft.readOnly || typeof current !== 'number') return;
    session.commitSet((v) => {
      (session.draft!.blocks[session.selected] as unknown as Record<string, number>)[field] = v;
    }, clampPower(current + d));
  }

  /**
   * Redessine les commandes du bloc sélectionné : un pas + / − par puissance (en % et en watts, ou en allure), une
   * pastille de durée (ou de distance), un badge de répétitions. Les répétitions étant liées, on règle un seul motif.
   */
  render(): void {
    const { session, plot, overlay, phone } = this.c;
    overlay.replaceChildren();
    if (!session.draft || session.draft.readOnly || !phone.matches) return;
    const b = session.draft.blocks[session.selected];
    const W = plot.clientWidth;
    const H = plot.clientHeight;
    if (!b || !W || !H) return;
    const sc = this.scale;
    const run = sc.sport === 'run';
    const f = sc.ref;
    const stepF = this.c.powerStep();
    const stepTxt = `${Math.round(stepF * 100)} %`;
    const w = session.workout();
    const peak = profilePeakW(w, f);
    const total = w.steps.reduce((t, s) => t + s.durationS, 0) || 1;
    const r = blockRanges(session.draft.blocks)[session.selected]!;
    const px = (s: number) => (s / total) * W;
    const topOf = (frac: number) => (1 - (frac * f) / peak) * H;
    const put = (node: HTMLElement, cx: number, top: number, half: number) => {
      node.style.left = `${Math.max(half, Math.min(W - half, cx))}px`;
      node.style.top = `${Math.max(2, top)}px`;
      overlay.append(node);
    };
    const step = (txt: string, label: string, act: () => void) => {
      const x = el('button', { type: 'button', textContent: txt });
      x.setAttribute('aria-label', label);
      x.addEventListener('click', act);
      return x;
    };
    /** Pastille de durée : au-dessus de la barre s'il y a la place, sinon en haut du profil ; les capsules passent alors dessous. */
    const CHIP_ROOM = 34;
    const capMin = (barTop: number) => (barTop >= CHIP_ROOM ? 0 : 32);
    /** Valeur touchable : ouvre la saisie d'un chiffre exact. */
    const val = (what: string, spec: EditSpec, ...children: HTMLElement[]) => {
      const v = el('button', { type: 'button', className: 'ov-val' }, ...children);
      v.setAttribute('aria-label', tr('{what} : saisir une valeur', { what }));
      v.addEventListener('click', () => this.openEdit(spec));
      return v;
    };
    const cap = (field: PowerField, frac: number, cx: number, label: string, small: boolean, minTop: number, spec: EditSpec) => {
      // Course : l'allure en grand, la part du seuil dessous ; vélo : le pourcentage en grand, les watts dessous.
      const main = run ? sc.short(frac) : `${pct(frac)} %`;
      const sub = run ? `${pct(frac)} %` : sc.value(frac);
      const node = el(
        'div',
        { className: `ov-cap${small ? ' sm' : ''}` },
        step('+', run ? tr('{label} plus vite {step}', { label, step: stepTxt }) : tr('{label} plus {step}', { label, step: stepTxt }), () => this.bump(field, stepF)),
        val(label, spec, el('strong', { textContent: main }), el('small', { textContent: sub })),
        step('−', run ? tr('{label} moins vite {step}', { label, step: stepTxt }) : tr('{label} moins {step}', { label, step: stepTxt }), () => this.bump(field, -stepF)),
      );
      put(node, cx, Math.min(Math.max(topOf(frac) + 3, minTop), H - (small ? 74 : 84)), 16);
    };
    /** Durée (ou distance, en course) du bloc : l'effort pour des intervalles. */
    const chip = (cx: number, seconds: number, meters: number | undefined, barTop: number, spec: EditSpec) => {
      const unit = meters === undefined ? tr('Durée') : tr('Distance');
      const delta = meters === undefined ? '15 s' : `${DISTANCE_STEP_M} m`;
      const node = el(
        'div',
        { className: 'ov-chip' },
        step('−', tr('{unit} moins {delta}', { unit, delta }), () => session.updateSelected((x) => nudgeDuration(x, -DURATION_STEP_S))),
        val(unit, spec, el('strong', { textContent: meters === undefined ? formatDuration(seconds) : formatDistance(meters) })),
        step('+', tr('{unit} plus {delta}', { unit, delta }), () => session.updateSelected((x) => nudgeDuration(x, DURATION_STEP_S))),
      );
      put(node, cx, barTop >= CHIP_ROOM ? barTop - 30 : 2, 52);
    };
    /** Course : la partie principale (le palier, l'effort) se court au temps ou à la distance. */
    const unitToggle = (part: BlockPart) => {
      if (!run || !canRunDistance(b)) return;
      const byDist = partDistance(b, part) !== undefined;
      const set = (d: boolean) => () => session.updateSelected((x) => setPartByDistance(x, part, d, this.thresholdPace));
      const time = step(tr('Temps'), tr('Au temps'), set(false));
      const dist = step(tr('Distance'), tr('À la distance'), set(true));
      time.setAttribute('aria-pressed', String(!byDist));
      dist.setAttribute('aria-pressed', String(byDist));
      const node = el('div', { className: 'ov-chip ov-unit' }, time, dist);
      node.setAttribute('role', 'group');
      node.setAttribute('aria-label', b.type === 'intervals' ? tr('L’effort se court') : tr('Le palier se court'));
      put(node, 70, H - 30, 66);
    };
    const x0 = px(r.start);
    switch (b.type) {
      case 'intervals': {
        const onW = px(b.onS);
        const barTop = topOf(b.onPower);
        cap('onPower', b.onPower, x0 + onW / 2, tr('Effort'), false, capMin(barTop), { title: tr('Effort'), power: 'onPower', dur: 'on', cad: 'on' });
        cap('offPower', b.offPower, x0 + onW + px(b.offS) / 2, tr('Récupération'), true, 0, { title: tr('Récupération'), power: 'offPower', dur: 'off', cad: 'off' });
        chip(x0 + onW / 2, b.onS, b.onM, barTop, { title: b.onM === undefined ? tr('Durée de l’effort') : tr('Distance de l’effort'), dur: 'on' });
        const reps = el(
          'div',
          { className: 'ov-chip ov-reps' },
          step('−', tr('Une répétition de moins'), () => session.updateSelected((x) => (x.type === 'intervals' ? { ...x, repeat: Math.max(1, x.repeat - 1) } : x))),
          val(tr('Répétitions'), { title: tr('Répétitions'), reps: true }, el('strong', { textContent: `× ${b.repeat}` })),
          step('+', tr('Une répétition de plus'), () => session.updateSelected((x) => (x.type === 'intervals' ? { ...x, repeat: Math.min(50, x.repeat + 1) } : x))),
        );
        put(reps, px(r.end) - 48, 4, 44);
        unitToggle('on');
        break;
      }
      case 'steady': {
        const center = x0 + px(b.durationS) / 2;
        const label = run ? tr('Allure') : tr('Puissance');
        if (b.powerTo === undefined) {
          cap('power', b.power, center, label, false, capMin(topOf(b.power)), { title: label, power: 'power', dur: 'block', cad: 'on' });
        } else {
          cap('power', b.power, center - 22, tr('Minimum'), true, capMin(Math.min(topOf(b.power), topOf(b.powerTo))), { title: tr('Minimum'), power: 'power', dur: 'block', cad: 'on' });
          cap('powerTo', b.powerTo, center + 22, tr('Maximum'), true, 0, { title: tr('Maximum'), power: 'powerTo', dur: 'block', cad: 'on' });
        }
        chip(center, b.durationS, b.distanceM, Math.min(topOf(b.power), topOf(b.powerTo ?? b.power)), { title: b.distanceM === undefined ? tr('Durée') : tr('Distance'), dur: 'block' });
        unitToggle('block');
        break;
      }
      case 'warmup':
      case 'cooldown':
      case 'ramp': {
        const bw = px(b.durationS);
        const barTop = Math.min(topOf(b.from), topOf(b.to));
        if (bw >= 52) {
          cap('from', b.from, x0 + bw * 0.22, tr('Début'), true, capMin(barTop), { title: tr('Début'), power: 'from', dur: 'block', cad: 'on' });
          cap('to', b.to, x0 + bw * 0.78, tr('Fin'), true, capMin(barTop), { title: tr('Fin'), power: 'to', dur: 'block', cad: 'on' });
        } else {
          // Trop étroit pour deux capsules : une seule (la fin), dont la saisie règle aussi le début.
          cap('to', b.to, x0 + bw / 2, tr('Fin'), true, capMin(barTop), { title: tr('Début et fin'), power: 'from', power2: 'to', dur: 'block', cad: 'on' });
        }
        chip(x0 + bw / 2, b.durationS, undefined, barTop, { title: tr('Durée'), dur: 'block' });
        break;
      }
      case 'free':
        chip(x0 + px(b.durationS) / 2, b.durationS, undefined, 0, { title: tr('Durée'), dur: 'block' });
        break;
    }
  }
}
