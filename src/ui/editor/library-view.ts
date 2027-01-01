import { tr, trn } from '../../shared/i18n/tr';
import type { EditorSession } from '../../app/editor-session';
import { blocksToWorkout, workoutStats, workoutToBlocks, type EditorBlock } from '../../domain/workout/blocks';
import type { SavedWorkout, WorkoutLibrary } from '../../domain/workout/library';
import type { Sport, Workout } from '../../domain/workout/model';
import { agenda } from '../../domain/workout/schedule';
import { samplesFor } from '../../domain/workout/samples';
import { estimatedDistanceM, formatKm, scaleFor, type IntensityScale } from '../../domain/workout/scale';
import { byId, el, fmtLong, fold, miniProfile } from './dom';
import { archiveGroups, plannedGroups, providerOf, type ArchiveFilter, type PlannedRow, type RowExtra } from './planned-rows';

export interface LibraryViewContext {
  session: EditorSession;
  library: WorkoutLibrary;
  ftp: () => number;
  /** Le jour d'aujourd'hui, « AAAA-MM-JJ ». */
  today: () => string;
  /** Allure au seuil du coureur à pied, en s/km. */
  thresholdPace: () => number;
  /** Le sport du garage : la bibliothèque ne montre que ses séances. */
  sport: () => Sport;
  log: (message: string) => void;
  /** Le coureur ouvre cette séance (clé `lib:<id>` ou `sample:<id>`). */
  onPick: (key: string) => void;
  /** Le coureur veut supprimer cette séance. */
  onRemove: (w: SavedWorkout) => void;
}

/**
 * La bibliothèque de l'écran Séances : mes séances (avec la séance en cours si elle n'est pas encore enregistrée), les
 * modèles livrés, la recherche, et le message de la bibliothèque (le journal est masqué sur cet écran). Les séances
 * planifiées sont groupées par date, et celles faites ou manquées sont dans l'archive (planned-rows.ts).
 */
export class LibraryView {
  private mode: 'todo' | 'archive' = 'todo';
  private filter: ArchiveFilter = 'all';

  constructor(private readonly c: LibraryViewContext) {
    byId('lib-archive-open').addEventListener('click', () => this.show('archive'));
    byId('lib-back').addEventListener('click', () => this.show('todo'));
    for (const b of byId('lib-filters').querySelectorAll('button')) {
      b.addEventListener('click', () => {
        this.filter = b.dataset.filter as ArchiveFilter;
        this.render();
      });
    }
  }

  /** Montre les séances à faire, ou l'archive. */
  show(mode: 'todo' | 'archive'): void {
    this.mode = mode;
    this.render();
    byId(mode === 'archive' ? 'lib-back' : 'lib-archive-open').focus();
  }

  /** Message dans la bibliothèque : import refusé, enregistrement impossible. Il est aussi journalisé. */
  say(msg?: string): void {
    const p = byId('lib-msg');
    p.textContent = msg ?? '';
    p.hidden = !msg;
    if (msg) this.c.log(msg);
  }

  private scale(sport: Sport): IntensityScale {
    return scaleFor(sport, this.c.ftp(), this.c.thresholdPace());
  }

  /** Durée, puissance moyenne (ou distance, en course) et charge d'une suite de blocs, en une ligne. */
  summary(blocks: EditorBlock[], sport: Sport = 'ride'): string {
    const w = blocksToWorkout('x', undefined, blocks, sport);
    const sc = this.scale(sport);
    const s = workoutStats(w, sc.ref);
    const middle = sport === 'run' ? `≈ ${formatKm(estimatedDistanceM(w.steps, this.c.thresholdPace()))}` : `${s.avgW} W`;
    return tr('{durationS} · {middle} · charge {load}', { durationS: fmtLong(s.durationS), middle, load: s.load });
  }

  private row(key: string, w: Workout, meta: string, pressed: boolean, onPick?: () => void, onRemove?: () => void, extra: RowExtra = {}) {
    const text = el('span', { className: 'lib-text' }, el('strong', { textContent: w.name || tr('Séance sans nom') }), el('small', { textContent: meta }), ...(extra.sub ? [extra.sub] : []));
    const profile = miniProfile(w, this.scale(w.sport ?? 'ride'));
    // Une séance planifiée porte sa date en tête de ligne ; son profil passe à la fin.
    const main = el('button', { type: 'button', className: extra.tile ? 'lib-item dated' : 'lib-item' }, ...(extra.tile ? [extra.tile, text, profile] : [profile, text]));
    main.dataset.key = key;
    main.setAttribute('aria-pressed', String(pressed));
    if (onPick) main.addEventListener('click', onPick);
    const row = el('li', { className: 'lib-row' }, main);
    if (onRemove) {
      const del = el('button', { type: 'button', className: 'lib-del', textContent: '✕', title: tr('Supprimer') });
      del.setAttribute('aria-label', tr('Supprimer la séance « {name} »', { name: w.name }));
      del.addEventListener('click', onRemove);
      row.append(del);
    }
    return row;
  }

  render(): void {
    const { session, library, onPick, onRemove } = this.c;
    // Les lignes sont reconstruites à chaque ouverture : le focus clavier revient sur la même ligne.
    const active = document.activeElement;
    const focusKey = active instanceof HTMLElement && active.closest('.sea-lib') ? active.dataset.key : undefined;
    const q = fold(byId<HTMLInputElement>('lib-search').value.trim());
    const match = (name: string) => !q || fold(name).includes(q);
    const current = session.keyOf(session.draft);

    const sport = this.c.sport();
    const today = this.c.today();
    const all = library.list().filter((w) => (w.sport ?? 'ride') === sport);
    const everything = agenda(all, today);
    const found = agenda(all.filter((x) => match(x.name)), today);
    const planned: PlannedRow = (w, kind, extra) => {
      const key = `lib:${w.id}`;
      const blocks = blocksToWorkout(w.name, w.description, w.blocks, w.sport);
      const length = fmtLong(workoutStats(blocks, this.scale(w.sport ?? 'ride').ref).durationS);
      const meta = [length, kind === 'planned' && w.sport !== 'run' ? `${workoutStats(blocks, this.c.ftp()).avgW} W` : '', providerOf(w)].filter(Boolean).join(' · ');
      return this.row(key, blocks, meta, current === key, () => onPick(key), () => onRemove(w), extra);
    };

    const aside = document.querySelector<HTMLElement>('.sea-lib')!;
    aside.dataset.mode = this.mode;
    byId('lib-title').textContent = this.mode === 'archive' ? tr('Archive') : tr('Séances');
    byId('lib-back').hidden = this.mode !== 'archive';
    byId('lib-filters').hidden = this.mode !== 'archive';
    const count = (k: ArchiveFilter) => everything.archive.filter((x) => k === 'all' || x.kind === k).length;
    for (const b of byId('lib-filters').querySelectorAll('button')) {
      const k = b.dataset.filter as ArchiveFilter;
      b.setAttribute('aria-pressed', String(k === this.filter));
      b.querySelector('span')!.textContent = String(count(k));
    }
    byId('lib-archive-count').textContent = trn(count('all'), '{n} séance', '{n} séances');
    byId('lib-archive').replaceChildren(...(this.mode === 'archive' ? archiveGroups(found.archive, this.filter, planned) : []));
    byId('lib-agenda').replaceChildren(...(this.mode === 'todo' ? plannedGroups(found, today, planned) : []));

    const saved = everything.undated;
    const mine: HTMLElement[] = [];
    // Une séance nouvelle, importée ou copiée n'est pas encore dans la bibliothèque : on la montre en tête, ouverte.
    if (session.draft && !session.draft.id && !session.draft.readOnly) mine.push(this.row('draft', session.workout(), tr('Non enregistrée'), true));
    for (const w of found.undated) {
      const key = `lib:${w.id}`;
      mine.push(this.row(key, blocksToWorkout(w.name, w.description, w.blocks, w.sport), this.summary(w.blocks, w.sport), current === key, () => onPick(key), () => onRemove(w)));
    }
    if (!mine.length) mine.push(el('li', { className: 'note', textContent: saved.length ? tr('Aucune séance ne correspond.') : tr('Aucune séance enregistrée : crée-en une ou duplique un modèle.') }));
    byId('lib-list').replaceChildren(...mine);
    byId('lib-count').textContent = String(saved.length);

    const models = samplesFor(sport);
    const samples = models.flatMap((s) => {
      const w = session.sampleWorkout(s.id);
      return w && match(w.name)
        ? [this.row(`sample:${s.id}`, w, this.summary(workoutToBlocks(w, this.c.ftp()).blocks, w.sport), current === `sample:${s.id}`, () => onPick(`sample:${s.id}`))]
        : [];
    });
    byId('lib-samples').replaceChildren(...(samples.length ? samples : [el('li', { className: 'note', textContent: tr('Aucun modèle ne correspond.') })]));
    byId('lib-sample-count').textContent = String(models.length);

    if (focusKey) document.querySelector<HTMLElement>(`.sea-lib [data-key="${CSS.escape(focusKey)}"]`)?.focus();
  }
}
