import { tr } from '../../shared/i18n/tr';
import type { EditorSession } from '../../app/editor-session';
import { BLOCK_LABEL, type EditorBlock } from '../../domain/workout/blocks';
import { canRunDistance, describeBlock, partDistance, setPartByDistance, setPartDistance, type BlockPart } from '../../domain/workout/block-ops';
import { DISTANCE_LIMITS_M } from '../../domain/workout/blocks';
import { DISTANCE_STEP_M, type IntensityScale } from '../../domain/workout/scale';
import { setBlocked } from '../shared/blocked';
import { formatDuration, parseDuration } from '../shared/duration';
import { button, byId, el, pct } from './dom';

export interface BlockInspectorContext {
  session: EditorSession;
  /** Pas d'un + / − de puissance ou d'allure, en fraction (5 % à vélo, 1 % en course). */
  powerStep: () => number;
  /** Redessine tout l'écran de l'éditeur, sauf la ligne de réglages (la frappe est en cours dans un de ses champs). */
  redrawExceptInspector: () => void;
  /** Redessine tout l'écran, ligne de réglages comprise (la frappe est finie). */
  redraw: () => void;
  saveAsBlock: (b: EditorBlock) => void;
  openCadence: () => void;
  /** Ferme les panneaux du téléphone (une action faite, le menu « ⋯ » se referme). */
  closePanel: () => void;
}

/** Légende « Effort · Seuil » ; la zone est omise quand elle répète le nom (« Récupération · Récupération »). */
const legendText = (name: string, zone?: string) => (zone && zone !== name ? `${name} · ${zone}` : name);

/**
 * La ligne de réglages du bloc sélectionné (puissance, durée, répétitions, actions), sous le profil : la même chose que
 * les commandes posées sur le bloc du téléphone, avec des champs pour taper une valeur. La phrase qui décrit le bloc et
 * les légendes de zone suivent la frappe sans reconstruire les champs (`refreshText`).
 */
export class BlockInspector {
  private readonly form = byId<HTMLFormElement>('ed-inspector');

  private get scale(): IntensityScale {
    return this.c.session.scale();
  }

  /** La valeur réelle à côté du pourcentage : « 263 W », ou « 4:46 /km · 12,6 km/h » en course. */
  private realValue(f: number): string {
    const sc = this.scale;
    return sc.sport === 'run' ? `${sc.value(f)} · ${sc.extra(f)}` : sc.value(f);
  }

  constructor(private readonly c: BlockInspectorContext) {
    // Fin d'une frappe : la prochaine saisie ouvrira une nouvelle entrée d'historique, et les champs reprennent leur forme normale.
    this.form.addEventListener('focusout', () => {
      const { session } = this.c;
      if (!session.typing) return;
      session.typing = false;
      setTimeout(() => {
        if (!this.form.contains(document.activeElement)) this.c.redraw();
      });
    });
    this.form.addEventListener('submit', (e) => e.preventDefault());
  }

  /** Champ de puissance (ou d'allure) en % avec boutons ± un pas ; `key` sert à rendre le focus après redessin. */
  private powerStepper(label: string, value: number, set: (v: number) => void, key: string, allowZero = false) {
    const stepF = this.c.powerStep();
    const run = this.scale.sport === 'run';
    const input = el('input', { type: 'number', value: String(pct(value)), min: allowZero ? '0' : '1', max: '300', step: '1' });
    input.setAttribute('aria-label', tr('{label}, en % {ref}', { label, ref: this.scale.ofRef }));
    input.dataset.key = `${key}-in`;
    input.addEventListener('input', () => {
      const v = Number(input.value);
      const ok = input.value.trim() !== '' && (allowZero ? v >= 0 : v > 0) && v <= 300;
      input.classList.toggle('invalid', !ok);
      if (!ok) return;
      this.liveEdit(() => set(v / 100));
    });
    const step = (d: number) => {
      const b = el('button', { type: 'button', textContent: d > 0 ? '+' : '−' });
      const by = { label, step: `${Math.round(stepF * 100)} %` };
      b.setAttribute('aria-label', d > 0 ? (run ? tr('{label} plus vite {step}', by) : tr('{label} plus {step}', by)) : run ? tr('{label} moins vite {step}', by) : tr('{label} moins {step}', by));
      b.dataset.key = `${key}-${d > 0 ? 'up' : 'down'}`;
      b.addEventListener('click', () => {
        // Part de ce qui est affiché : une valeur tapée juste avant n'a pas encore redessiné le champ.
        const typed = Number(input.value) / 100;
        const base = input.value.trim() !== '' && typed > 0 ? typed : value;
        // Les setters écrivent dans le bloc sélectionné du brouillon : la session le copie d'abord, l'historique garde l'original.
        this.c.session.commitSet(set, Math.min(3, Math.max(0.05, Math.round((base + d) * 100) / 100)));
      });
      return b;
    };
    // La vraie valeur, à côté du pourcentage : elle suit la frappe (voir refreshText).
    const watts = el('span', { className: 'watts', textContent: this.realValue(value) });
    watts.dataset.power = key;
    return el('div', { className: 'stepper' }, step(-stepF), input, el('span', { textContent: '%' }), step(stepF), watts);
  }

  /**
   * Durée d'une partie du bloc ; en course à pied, pour un palier ou un intervalle, le choix « temps » ou « distance » et
   * le champ qui va avec (la distance en mètres, par pas de 100 m).
   */
  private amountField(label: string, distanceLabel: string, part: BlockPart, seconds: number, set: (v: number) => void, key: string) {
    const { session } = this.c;
    const b = session.draft!.blocks[session.selected]!;
    if (this.scale.sport !== 'run' || !canRunDistance(b)) return this.durationField(label, seconds, set, key);
    const meters = partDistance(b, part);
    const pace = this.scale.thresholdPaceSPerKm ?? 300;
    const toggle = (text: string, byDistance: boolean) => {
      const t = el('button', { type: 'button', textContent: text, className: 'unit' });
      t.setAttribute('aria-pressed', String((meters !== undefined) === byDistance));
      t.dataset.key = `${key}-${byDistance ? 'm' : 's'}`;
      t.addEventListener('click', () => session.updateSelected((x) => setPartByDistance(x, part, byDistance, pace)));
      return t;
    };
    const unit = el('div', { className: 'units' }, toggle(tr('temps'), false), toggle(tr('distance'), true));
    unit.setAttribute('role', 'group');
    unit.setAttribute('aria-label', tr('{label} : au temps ou à la distance', { label }));
    if (meters === undefined) return el('div', { className: 'amount' }, unit, this.durationField(label, seconds, set, key));
    const input = el('input', { type: 'number', value: String(meters), min: String(DISTANCE_LIMITS_M.min), max: String(DISTANCE_LIMITS_M.max), step: String(DISTANCE_STEP_M) });
    input.setAttribute('aria-label', tr('{n}, en mètres', { n: distanceLabel }));
    input.dataset.key = `${key}-dist`;
    input.addEventListener('input', () => {
      const v = Math.round(Number(input.value));
      const ok = v >= DISTANCE_LIMITS_M.min && v <= DISTANCE_LIMITS_M.max;
      input.classList.toggle('invalid', !ok);
      if (ok) this.liveEdit(() => (session.draft!.blocks[session.selected] = setPartDistance(session.draft!.blocks[session.selected]!, part, v)));
    });
    return el('div', { className: 'amount' }, unit, el('label', { className: 'dur' }, tr('distance'), input, el('span', { textContent: 'm' })));
  }

  private durationField(label: string, value: number, set: (v: number) => void, key: string) {
    const input = el('input', { type: 'text', value: formatDuration(value), inputMode: 'numeric', placeholder: 'mm:ss' });
    input.setAttribute('aria-label', label);
    input.dataset.key = key;
    input.addEventListener('input', () => {
      const v = parseDuration(input.value);
      input.classList.toggle('invalid', v === undefined || v < 1);
      if (v === undefined || v < 1) return;
      this.liveEdit(() => set(v));
    });
    return el('label', { className: 'dur' }, tr('durée'), input);
  }

  private countStepper(value: number, set: (v: number) => void) {
    const input = el('input', { type: 'number', value: String(value), min: '1', step: '1' });
    input.setAttribute('aria-label', tr('Répétitions'));
    input.dataset.key = 'rep-in';
    input.addEventListener('input', () => {
      const v = Number(input.value);
      const ok = Number.isInteger(v) && v >= 1 && v <= 50;
      input.classList.toggle('invalid', !ok);
      if (ok) this.liveEdit(() => set(v));
    });
    const step = (d: number) => {
      const b = el('button', { type: 'button', textContent: d > 0 ? '+' : '−' });
      b.setAttribute('aria-label', d > 0 ? tr('Une répétition de plus') : tr('Une répétition de moins'));
      b.dataset.key = `rep-${d > 0 ? 'up' : 'down'}`;
      b.addEventListener('click', () =>
        this.c.session.updateSelected((x) => (x.type === 'intervals' ? { ...x, repeat: Math.max(1, Math.min(50, x.repeat + d)) } : x)),
      );
      return b;
    };
    return el('div', { className: 'stepper' }, step(-1), input, step(1));
  }

  /** Frappe dans un champ : on modifie le brouillon en place et on redessine tout sauf la ligne de réglages. */
  private liveEdit(apply: () => void) {
    const { session } = this.c;
    if (!session.draft || session.draft.readOnly) return;
    if (!session.typing) {
      session.history.record(session.draft.blocks);
      session.typing = true;
    }
    apply();
    this.c.redrawExceptInspector();
  }

  private fieldset(name: string, zone: string | undefined, main: boolean, ...children: Node[]) {
    const f = el('fieldset', { className: main ? 'main' : '' }, el('legend', { textContent: legendText(name, zone) }), ...children);
    f.dataset.legend = name;
    return f;
  }

  /** Actions du bloc sélectionné : cadence, déplacer, dupliquer, séparer, enregistrer comme bloc, supprimer. */
  private blockActions(b: EditorBlock, keyed: boolean): HTMLElement {
    const { session } = this.c;
    const actions = el('div', { className: 'actions' });
    if (b.type !== 'free' && this.scale.sport !== 'run') {
      const c = b.cadenceRpm;
      const cadenceRpmTo = 'cadenceRpmTo' in b ? b.cadenceRpmTo : undefined;
      const cadenceLabel = c === undefined ? tr('Cadence…') : `${c}${cadenceRpmTo !== undefined ? `–${cadenceRpmTo}` : ''} rpm…`;
      actions.append(button(cadenceLabel, () => this.c.openCadence(), 'secondary'));
      actions.lastElementChild!.setAttribute('title', tr('Cadence cible du bloc (facultative)'));
      actions.lastElementChild!.classList.add('act-cadence');
    }
    actions.append(
      button(tr('← Avant'), () => session.moveSelected(-1), 'secondary'),
      button(tr('Après →'), () => session.moveSelected(1), 'secondary'),
      button(tr('Dupliquer'), () => session.duplicateSelected(), 'secondary'),
    );
    if (b.type === 'intervals') {
      const split = button(tr('Séparer'), () => session.splitSelected(), 'secondary');
      split.title = tr('Séparer les répétitions en blocs individuels');
      actions.append(split);
    }
    const keep = button(tr('Enregistrer comme bloc'), () => this.c.saveAsBlock(b), 'secondary');
    keep.title = tr('Le ranger dans « Mes blocs », sur l’étagère');
    actions.append(keep, button(tr('Supprimer'), () => session.deleteSelected(), 'secondary danger'));
    if (keyed) actions.querySelectorAll('button').forEach((x, i) => (x.dataset.key = `act-${i}`));
    const [before, after] = [...actions.querySelectorAll('button')].filter((x) => /Avant|Après/.test(x.textContent ?? ''));
    if (before) setBlocked(before, session.selected === 0 ? tr('C’est déjà le premier bloc.') : undefined);
    if (after) setBlocked(after, session.selected === session.draft!.blocks.length - 1 ? tr('C’est déjà le dernier bloc.') : undefined);
    // Sur téléphone, ces actions vivent dans le menu « ⋯ » : une action faite, il se referme.
    actions.addEventListener('click', () => this.c.closePanel());
    return actions;
  }

  /** Reconstruit la ligne de réglages du bloc sélectionné (et son menu d'actions du téléphone). */
  render(): void {
    const { session } = this.c;
    const active = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.key : undefined;
    const b = session.draft!.blocks[session.selected];
    if (!b) {
      this.form.replaceChildren(el('p', { className: 'note', textContent: tr('Aucun bloc : ajoute-en depuis l’étagère.') }));
      byId('ed-bactions').replaceChildren();
      return;
    }
    const sc = this.scale;
    const cur = () => session.draft!.blocks[session.selected]!;
    const set = <K extends string>(k: K) => (v: number) => ((cur() as unknown as Record<K, number>)[k] = v);
    const z = (p: number) => sc.zoneName(sc.zoneOf(p));

    const actions = this.blockActions(b, true);

    const line = el('div', { className: 'ed-line' });
    switch (b.type) {
      case 'intervals': {
        const schema = el(
          'div',
          { className: 'rep-schema' },
          el('span', { textContent: tr('Une répétition') }),
          el('div', { className: 'bars' }),
          el('span', { textContent: `${b.onM === undefined ? formatDuration(b.onS) : `${b.onM} m`} + ${b.offM === undefined ? formatDuration(b.offS) : `${b.offM} m`}, × ${b.repeat}` }),
        );
        const bars = schema.querySelector('.bars')!;
        for (const [s, p] of [[b.onS, b.onPower], [b.offS, b.offPower]] as const) {
          const bar = el('span');
          bar.style.flex = String(s);
          bar.style.height = `${Math.min(100, (p / Math.max(b.onPower, b.offPower)) * 100)}%`;
          bar.style.background = `var(--${sc.zoneOf(p)})`;
          bars.append(bar);
        }
        line.append(
          schema,
          this.fieldset(tr('Répétitions'), undefined, false, this.countStepper(b.repeat, set('repeat'))),
          this.fieldset(tr('Effort'), z(b.onPower), true, this.powerStepper(tr('Effort'), b.onPower, set('onPower'), 'on'), this.amountField(tr('Durée de l’effort'), tr('Distance de l’effort'), 'on', b.onS, set('onS'), 'on-dur')),
          this.fieldset(tr('Récupération'), z(b.offPower), false, this.powerStepper(tr('Récupération'), b.offPower, set('offPower'), 'off'), this.amountField(tr('Durée de la récupération'), tr('Distance de la récupération'), 'off', b.offS, set('offS'), 'off-dur')),
        );
        break;
      }
      case 'steady':
        line.append(this.fieldset(sc.sport === 'run' ? tr('Allure') : tr('Puissance'), z(b.power), true, this.powerStepper(tr('Minimum'), b.power, set('power'), 'p', b.powerTo !== undefined), ...(b.powerTo !== undefined ? [this.powerStepper(tr('Maximum'), b.powerTo, set('powerTo'), 'p-to', true)] : []), this.amountField(tr('Durée du palier'), tr('Distance du palier'), 'block', b.durationS, set('durationS'), 'dur')));
        break;
      case 'warmup':
      case 'cooldown':
      case 'ramp':
        line.append(
          this.fieldset(tr('Début'), z(b.from), true, this.powerStepper(tr('Début'), b.from, set('from'), 'from'), this.durationField(tr('Durée du bloc'), b.durationS, set('durationS'), 'dur')),
          this.fieldset(tr('Fin'), z(b.to), false, this.powerStepper(tr('Fin'), b.to, set('to'), 'to')),
        );
        break;
      case 'free':
        line.append(this.fieldset(tr('Libre'), tr('sans consigne'), true, this.durationField(tr('Durée du bloc'), b.durationS, set('durationS'), 'dur')));
        break;
    }

    const sentence = el('p', { className: 'sentence', textContent: describeBlock(b, sc) });
    if (b.type === 'intervals') sentence.title = tr('Les {repeat} répétitions sont modifiées ensemble', { repeat: b.repeat });
    // Sur téléphone, l'inspecteur est une feuille (bouton ⋯ sous le profil) : titre et bouton Fermer en tête.
    const close = el('button', { type: 'button', className: 'sheet-x', textContent: tr('Fermer') });
    close.dataset.openPanel = '';
    const head = el('div', { className: 'sheet-head' }, el('strong', { textContent: tr('{n} · bloc {n2} sur {blocks}', { n: BLOCK_LABEL[b.type], n2: session.selected + 1, blocks: session.draft!.blocks.length }) }), close);
    // Sur téléphone, l'inspecteur n'est plus qu'un menu d'actions : une action faite, il se referme.
    this.form.replaceChildren(head, sentence, el('div', { className: 'ed-body' }, line, actions));
    byId('ed-bactions').replaceChildren(this.blockActions(b, false)); // le même menu, dans le « ⋯ » de l'en-tête (téléphone)
    if (active) this.form.querySelector<HTMLElement>(`[data-key="${active}"]`)?.focus();
  }

  /** Pendant la frappe : la phrase et les zones des légendes suivent, sans reconstruire les champs. */
  refreshText(): void {
    const b = this.c.session.draft!.blocks[this.c.session.selected];
    if (!b) return;
    const sentence = this.form.querySelector('.sentence');
    const sc = this.scale;
    if (sentence) sentence.textContent = describeBlock(b, sc);
    const z = (p: number) => sc.zoneName(sc.zoneOf(p));
    const legends: Record<string, string | undefined> = {
      Effort: b.type === 'intervals' ? z(b.onPower) : undefined,
      Récupération: b.type === 'intervals' ? z(b.offPower) : undefined,
      Puissance: b.type === 'steady' ? z(b.power) : undefined,
      Allure: b.type === 'steady' ? z(b.power) : undefined,
      Début: 'from' in b ? z(b.from) : undefined,
      Fin: 'to' in b ? z(b.to) : undefined,
    };
    const power: Record<string, number | undefined> = {
      on: b.type === 'intervals' ? b.onPower : undefined,
      off: b.type === 'intervals' ? b.offPower : undefined,
      p: b.type === 'steady' ? b.power : undefined,
      'p-to': b.type === 'steady' ? b.powerTo : undefined,
      from: 'from' in b ? b.from : undefined,
      to: 'to' in b ? b.to : undefined,
    };
    this.form.querySelectorAll<HTMLElement>('.watts[data-power]').forEach((w) => {
      const v = power[w.dataset.power!];
      if (v !== undefined) w.textContent = this.realValue(v);
    });
    this.form.querySelectorAll<HTMLFieldSetElement>('fieldset[data-legend]').forEach((fs) => {
      const zone = legends[fs.dataset.legend!];
      if (zone) fs.querySelector('legend')!.textContent = legendText(fs.dataset.legend!, zone);
    });
  }
}
