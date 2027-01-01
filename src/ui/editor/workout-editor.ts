import { tr } from '../../shared/i18n/tr';
import { BLOCK_LABEL, defaultBlock, toZwo, type EditorBlock, type WorkoutStats } from '../../domain/workout/blocks';
import { runDefaultBlock } from '../../domain/workout/run-presets';
import { estimatedDistanceM, formatKm } from '../../domain/workout/scale';
import { blockShort, nudgeDuration, nudgePower } from '../../domain/workout/block-ops';
import { EditorSession, type EditorDraft } from '../../app/editor-session';
import type { BlockLibrary } from '../../domain/workout/block-library';
import type { SavedWorkout, WorkoutLibrary } from '../../domain/workout/library';
import type { Sport, Workout } from '../../domain/workout/model';
import { localDay } from '../../domain/workout/plan-return';
import type { ZoneTimes } from '../../domain/workout/zones';
import { setBlocked, type BlockReason } from '../shared/blocked';
import './seances.css';
import { BlockInspector } from './block-inspector';
import { GarminSender, type GarminPort } from '../../app/garmin-send';
import { IntervalsSender, type IntervalsSendPort } from '../../app/intervals-send';
import { NolioSender, type NolioSendPort } from '../../app/nolio-send';
import { BlockMover } from './block-mover';
import { BlockShelf } from './block-shelf';
import { CadenceDialog } from './cadence-dialog';
import { LibraryView } from './library-view';
import { DURATION_STEP_S, POWER_STEP, RUN_POWER_STEP } from './constants';
import { PhoneBlockControls } from './phone-controls';
import { ProfileChart } from './profile-chart';
import { WorkoutSummary } from './workout-summary';
import { planBadge, renderPlanBadge } from './plan-badge';
import { providerOf } from './planned-rows';
import { download, el, fmtLong, isElsewhere, isTyping, slug } from './dom';
import { setupGarminSend } from './garmin-send-dialog';
import { setupPlatformSend } from './platform-send-dialog';


type Draft = EditorDraft;

export interface EditorOptions {
  library: WorkoutLibrary;
  /** « Mes blocs » : blocs mis de côté par l'utilisateur, proposés dans l'étagère. */
  blocks: BlockLibrary;
  readFtp: () => number;
  /** Le jour d'aujourd'hui, « AAAA-MM-JJ » (par défaut, celui de l'appareil). */
  today?: () => string;
  /** Allure au seuil du coureur à pied, en s/km : les séances de course s'y rapportent. */
  thresholdPace: () => number;
  /** Le sport du garage : la bibliothèque montre ses séances, une nouvelle séance est de ce sport. */
  sport: () => Sport;
  /** Envoi d'une séance au calendrier Garmin Connect (app/garmin-send.ts). */
  garmin: { port: GarminPort };
  /** Envoi d'une séance au calendrier intervals.icu : le serveur ; la conversion (app/intervals-send.ts) vit avec l'éditeur, chargé à la demande. */
  intervals: IntervalsSendPort;
  /** Envoi d'une séance au calendrier Nolio, sur le même modèle. */
  nolio: NolioSendPort;
  log: (msg: string) => void;
  /** La bibliothèque a changé : la liste des séances de l'écran de sortie doit être reconstruite. */
  onLibraryChange: () => void;
  /** Séance choisie dans l'application (`lib:<id>` ou `sample:<id>`, vide si aucune) : celle que l'écran ouvre en premier. */
  currentChoice: () => string;
  /**
   * Cette séance est ouverte dans l'éditeur : elle devient la séance choisie de l'application. `byHand` : le coureur l'a
   * désignée (clic, enregistrement), l'écran ne l'a pas ouverte de lui-même.
   */
  onFocus: (key: string, byHand: boolean) => void;
  /** Rouler cette séance : va sur la sortie et la démarre. */
  onRide: (key: string) => void;
  /** Pourquoi on ne peut pas rouler maintenant (pas de trainer, séance déjà en cours), sinon `undefined`. */
  rideBlock: () => string | BlockReason | undefined;
}

/**
 * Écran « Séances » : bibliothèque (mes séances, modèles, import) et éditeur à profil direct, sur le même écran
 * (docs/design/seances.md). Une séance est toujours ouverte : en choisir une dans la bibliothèque l'ouvre
 * aussitôt. Le profil, la bande de structure et la ligne de réglages montrent le même bloc sélectionné ;
 * chaque modification passe par `commit`, qui l'inscrit dans l'historique avant de redessiner.
 * Un modèle s'ouvre en lecture seule : on peut le parcourir et le rouler, ou le dupliquer pour le modifier.
 */
export function setupWorkoutEditor(o: EditorOptions) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const editor = $('editor');
  const nameIn = $<HTMLInputElement>('ed-name');
  const descIn = $<HTMLTextAreaElement>('ed-desc');
  const plot = $('ed-plot');
  const tip = $('ed-tip');
  const inspector = $<HTMLFormElement>('ed-inspector');
  const sea = document.querySelector<HTMLElement>('.sea')!;
  const overlay = $('ed-over');
  /** Téléphone en paysage : écran sans défilement, commandes posées sur le bloc (docs/design/seances.md, piste J). */
  const PHONE = matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 460px)');
  /** Panneau ouvert sur téléphone : `lib` (bibliothèque), `more` (menu ⋯), `add`, `block` (réglages du bloc) ; vide : aucun. */
  const setPanel = (p = '') => {
    sea.dataset.panel = p;
  };
  setPanel();

  const ftp = () => o.readFtp();
  const today = o.today ?? (() => localDay(Date.now()));
  const session = new EditorSession({
    library: o.library,
    ftp,
    today,
    thresholdPace: o.thresholdPace,
    sport: o.sport,
    log: o.log,
    confirmDiscard: () => confirm(tr('Abandonner les modifications en cours ?')),
  });
  const workout = (): Workout => session.workout();
  const isDirty = () => session.isDirty();
  /** La séance ouverte est une séance de course : allures, distances, « Courir ». */
  const isRun = () => session.sport === 'run';
  /** Pas d'un + / − d'intensité : 5 % de la FTP à vélo, 1 % de l'allure au seuil en course (environ 3 s/km). */
  const powerStep = () => (isRun() ? RUN_POWER_STEP : POWER_STEP);

  // --- Bibliothèque ---

  /** Clé d'une séance ouverte : `lib:<id>` (enregistrée) ou `sample:<id>` (modèle) ; rien pour un brouillon. */
  const keyOf = (d: Draft | undefined = session.draft) => session.keyOf(d);

  // La bibliothèque (mes séances, modèles, recherche, message) : library-view.ts.
  // `pick` et `remove` sont plus bas : la vue les pose, la bibliothèque les appelle.
  const library = new LibraryView({ session, library: o.library, ftp, today, thresholdPace: o.thresholdPace, sport: o.sport, log: o.log, onPick: (key) => pick(key), onRemove: (w) => remove(w) });
  const say = (msg?: string) => library.say(msg);
  const renderLibrary = () => library.render();

  // --- Ouverture, enregistrement, modifications : l'état est dans la session (app/editor-session.ts) ---

  // La session publie ; la vue pose les questions, redessine et prévient l'application.
  session.on('opened', () => {
    nameIn.value = session.draft!.name;
    descIn.value = session.draft!.description;
    setPanel();
    say();
    renderLibrary();
    render();
    renderShelf();
  });
  session.on('changed', () => render());
  session.on('focused', (key) => o.onFocus(key, false));

  const open = (d: Draft, unsaved = false) => session.open(d, unsaved);
  const updateSelected = (f: (b: EditorBlock) => EditorBlock) => session.updateSelected(f);
  const select = (i: number) => session.select(i);
  const undo = () => session.undo();
  const redo = () => session.redo();

  /** Clic dans la bibliothèque : la séance s'ouvre, et devient la séance choisie de l'application. */
  function pick(key: string) {
    setPanel();
    if (key === keyOf()) return;
    if (session.openKey(key)) o.onFocus(key, true);
  }

  function remove(w: SavedWorkout) {
    if (!confirm(tr('Supprimer la séance « {name} » ?', { name: w.name }))) return;
    const wasOpen = session.removeSaved(w);
    o.log(`séance supprimée : ${w.name}`);
    renderLibrary();
    o.onLibraryChange();
    if (wasOpen) session.openFallback(true);
  }

  function openFromWorkoutFile(fileName: string, text: string) {
    const r = session.importFile(fileName, text);
    if (r.kind === 'error') say(tr('import impossible ({fileName}) : {message}', { fileName, message: r.message }));
    else if (r.kind === 'opened') for (const m of r.warnings) o.log(`import : ${m}`);
  }

  /** À l'arrivée sur l'écran : on ouvre la séance choisie dans l'application, sauf si un brouillon modifié est en cours. */
  function sync() {
    setPanel();
    if (!session.syncTo(o.currentChoice())) return;
    renderLibrary();
    render();
  }

  function save(): string | undefined {
    const r = session.save();
    if (!r) return undefined;
    if (r.kind === 'failed') {
      say(tr('enregistrement impossible (stockage du navigateur plein ou bloqué) : {message}', { message: r.message }));
      return undefined;
    }
    const saved = r.workout;
    nameIn.value = saved.name;
    say();
    o.log(`séance enregistrée : ${saved.name}`);
    renderLibrary();
    o.onLibraryChange();
    render();
    o.onFocus(`lib:${saved.id}`, true);
    return saved.id;
  }

  // --- Rendu ---

  function render(keepInspector = false) {
    if (!session.draft) return;
    const w = workout();
    const stats = session.stats();
    const zones = session.zones();
    const ro = !!session.draft.readOnly;
    const run = isRun();
    const km = run ? ` · ≈ ${formatKm(estimatedDistanceM(w.steps, o.thresholdPace()))}` : '';
    const source = session.draft.id ? o.library.get(session.draft.id) : undefined;
    const badge = source ? planBadge(source, today()) : undefined;
    const archived = !!session.draft.archived;
    renderPlanBadge($('ed-plan'), badge);
    $('ed-sub').textContent = `${badge ? `${badge.short} · ` : ''}${run ? tr('Course · ') : ''}${fmtLong(stats.durationS)}${km} · ${tr('charge {load}', { load: stats.load })}${ro && !archived ? tr(' · lecture seule') : isDirty() ? tr(' · modifiée') : ''}`;
    sea.classList.toggle('run', run);
    $('ed-ride-label').textContent = archived ? tr('Refaire') : run ? tr('Courir') : tr('Rouler');
    $('ed-ride').title = run ? tr('Enregistre la séance puis la lance sur la course') : tr('Enregistre la séance puis la lance sur la sortie');
    // Les calendriers Garmin et intervals.icu reçoivent des séances de vélo en watts : pas encore celles de course.
    $('ed-garmin').hidden = run;
    $('ed-intervals').hidden = run;
    $('ed-dirty').hidden = !isDirty();
    $('ed-readonly').hidden = !ro;
    const from = source ? providerOf(source) : '';
    $('ed-kicker').textContent = archived ? tr('Archive · {from}', { from }) : ro ? tr('Modèle') : badge ? tr('Séance planifiée · {from}', { from }) : session.draft.id ? tr('Mes séances') : tr('Nouvelle séance');
    $('ed-readonly').textContent = archived ? tr('Archivée · lecture seule') : tr('Modèle · lecture seule');
    $('ed-restore').hidden = !archived;
    $('ed-copy').textContent = archived ? tr('Dupliquer') : tr('Dupliquer pour modifier');
    $('ed-bbar').classList.toggle('locked', ro);
    nameIn.readOnly = ro;
    descIn.readOnly = ro;
    $('ed-save').hidden = ro;
    $('ed-export').hidden = ro;
    $('ed-copy').hidden = !ro;
    inspector.inert = ro;
    inspector.classList.toggle('ro', ro);
    const roReason = archived ? tr('Une séance archivée est en lecture seule : remets-la à faire ou duplique-la.') : tr('Un modèle est en lecture seule : duplique-le pour le modifier.');
    for (const id of ['ed-undo', 'ed-undo2']) setBlocked($<HTMLButtonElement>(id), session.history.canUndo ? undefined : ro ? roReason : tr('Rien à annuler pour l’instant.'));
    for (const id of ['ed-redo', 'ed-redo2']) setBlocked($<HTMLButtonElement>(id), session.history.canRedo ? undefined : ro ? roReason : tr('Rien à rétablir : tu n’as rien annulé.'));
    setBlocked($<HTMLButtonElement>('ed-del'), ro ? roReason : session.draft.blocks.length ? undefined : tr('Aucun bloc à supprimer.'));
    renderSummary(stats, zones);
    renderChart(w);
    renderBlockBar();
    if (keepInspector) refreshInspectorText();
    else renderInspector();
    renderZones(zones);
    const errors = session.errors();
    $('ed-errors').replaceChildren(...errors.map((e) => el('li', { textContent: e })));
    for (const id of ['ed-save', 'ed-export', 'ed-garmin', 'ed-intervals', 'ed-nolio']) setBlocked($<HTMLButtonElement>(id), errors.length ? tr('À corriger d’abord : {n}', { n: errors[0]! }) : undefined);
    renderRide(errors);
    renderOverlay();
  }

  /** « Rouler » attend une séance valide, puis un trainer connecté ; l'application rappelle quand la connexion change. */
  function renderRide(errors = session.errors()) {
    setBlocked($<HTMLButtonElement>('ed-ride'), errors.length ? tr('À corriger d’abord : {n}', { n: errors[0]! }) : o.rideBlock());
  }

  // Le résumé et le temps par zone (workout-summary.ts), le profil, son info-bulle et sa sélection (profile-chart.ts).
  const summary = new WorkoutSummary({ session });
  const chart = new ProfileChart({ session, plot, tip });
  const renderSummary = (s: WorkoutStats, z: ZoneTimes) => summary.renderSummary(s, z);
  const renderChart = (w: Workout) => chart.render(w);
  const renderZones = (z: ZoneTimes) => summary.renderZones(z);

  /**
   * Barre du bloc sélectionné, sous le profil : le profil montre déjà tous les blocs, en couleur, et se touche pour en
   * choisir un ; cette barre en donne le nom et le détail, la place (3/9), permet de passer au précédent ou au suivant,
   * et porte la poignée qui le déplace (voir plus bas).
   */
  function renderBlockBar() {
    const blocks = session.draft!.blocks;
    const b = blocks[session.selected];
    $('ed-bbar').hidden = !b;
    if (!b) return;
    $('bb-name').textContent = BLOCK_LABEL[b.type];
    $('bb-short').textContent = blockShort(b);
    $('bb-pos').textContent = `${session.selected + 1}/${blocks.length}`;
    const main = b.type === 'free' ? undefined : b.type === 'steady' ? b.power : b.type === 'intervals' ? b.onPower : (b.from + b.to) / 2;
    $('bb-main').style.borderLeftColor = main === undefined ? 'var(--muted)' : `var(--${session.scale().zoneOf(main)})`;
    $<HTMLButtonElement>('bb-prev').disabled = session.selected === 0;
    $<HTMLButtonElement>('bb-next').disabled = session.selected >= blocks.length - 1;
    $('bb-handle').hidden = blocks.length < 2;
  }

  // --- Étagère de blocs préfaits : onglets, cartes, « Mes blocs », glisser sur le profil (block-shelf.ts) ---

  const shelf = new BlockShelf({ session, blocks: o.blocks, log: o.log, say, plot, overlay });
  const renderShelf = () => shelf.render();
  const saveAsBlock = (b: EditorBlock) => shelf.saveAsBlock(b);

  /**
   * Téléphone : la barre du bloc sélectionné monte dans l'en-tête, à côté du titre, et l'étagère occupe le bas.
   * Ailleurs, elle reste sous le profil.
   */
  const barEl = $('ed-bbar');
  function placeBar() {
    const target = PHONE.matches ? document.querySelector<HTMLElement>('.sea-hero-row')! : document.querySelector<HTMLElement>('.ed-srow')!;
    if (barEl.parentElement !== target) target.prepend(barEl);
  }
  PHONE.addEventListener('change', placeBar);

  // --- Déplacer un bloc : on tient la poignée de la barre et on la fait glisser sur le profil (block-mover.ts) ---

  new BlockMover({ session, handle: $('bb-handle'), plot, overlay });
  $('bb-prev').addEventListener('click', () => select(session.selected - 1));
  $('bb-next').addEventListener('click', () => select(session.selected + 1));

  // --- Ligne de réglages du bloc sélectionné (block-inspector.ts) et cadence cible (cadence-dialog.ts) ---

  const cadence = new CadenceDialog(session);
  const inspectorView = new BlockInspector({
    session,
    powerStep,
    redrawExceptInspector: () => render(true),
    redraw: () => render(),
    saveAsBlock,
    openCadence: () => cadence.open(),
    closePanel: () => setPanel(),
  });
  const renderInspector = () => inspectorView.render();
  const refreshInspectorText = () => inspectorView.refreshText();
  const deleteSelected = () => session.deleteSelected();

  // --- Saisie d'une valeur exacte et commandes posées sur le bloc, au toucher (téléphone en paysage) : phone-controls.ts ---

  const phoneControls = new PhoneBlockControls({ session, powerStep, plot, overlay, phone: PHONE, setPanel });
  const renderOverlay = () => phoneControls.render();

  // --- Clavier ---

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sea.dataset.panel && editor.offsetParent !== null) setPanel();
    if (!session.draft || editor.offsetParent === null || isTyping(e.target)) return;
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if (ctrl && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
      return;
    }
    // Annuler et rétablir valent partout ; flèches et Suppr n'agissent sur les blocs que hors bibliothèque, étagère et navigation.
    if (ctrl || e.altKey || isElsewhere(e.target)) return;
    switch (e.key) {
      case 'ArrowUp':
      case 'ArrowDown':
        e.preventDefault();
        updateSelected((b) => nudgePower(b, e.key === 'ArrowUp' ? powerStep() : -powerStep()));
        break;
      case 'ArrowLeft':
      case 'ArrowRight': {
        e.preventDefault();
        const d = e.key === 'ArrowRight' ? 1 : -1;
        if (e.shiftKey) updateSelected((b) => nudgeDuration(b, d * DURATION_STEP_S));
        else select(session.selected + d);
        break;
      }
      case 'Delete':
      case 'Backspace':
        e.preventDefault();
        deleteSelected();
        break;
    }
  });

  // --- Branchements ---

  nameIn.addEventListener('input', () => {
    if (!session.draft || session.draft.readOnly) return;
    session.draft.name = nameIn.value;
    $('ed-dirty').hidden = !isDirty();
    // Un brouillon est montré dans la bibliothèque sous son nom : on le tient à jour sans reconstruire la liste.
    const row = document.querySelector('.sea-lib [data-key="draft"] strong');
    if (row) row.textContent = session.draft.name || tr('Séance sans nom');
  });
  descIn.addEventListener('input', () => {
    if (!session.draft || session.draft.readOnly) return;
    session.draft.description = descIn.value;
    $('ed-dirty').hidden = !isDirty();
  });
  $('ed-undo').addEventListener('click', undo);
  $('ed-redo').addEventListener('click', redo);
  $('ed-del').addEventListener('click', deleteSelected); // téléphone : sans passer par le menu « ⋯ » (annulable)
  $('ed-undo2').addEventListener('click', undo);
  $('ed-redo2').addEventListener('click', redo);
  // Boutons de panneau (téléphone) : un second tap referme ; le voile referme aussi.
  sea.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-open-panel]');
    if (!t) return;
    const next = t.dataset.openPanel ?? '';
    setPanel(next && sea.dataset.panel === next ? '' : next);
  });
  // Une nouvelle séance est du sport du garage : en course, des blocs aux allures d'un coureur.
  $('lib-new').addEventListener('click', () => {
    const run = o.sport() === 'run';
    const block = run ? runDefaultBlock : defaultBlock;
    open({ name: run ? tr('Nouvelle course') : tr('Nouvelle séance'), description: '', blocks: [block('warmup'), block('intervals'), block('cooldown')], ...(run ? { sport: 'run' as const } : {}) }, true);
  });
  $('lib-search').addEventListener('input', renderLibrary);
  const importIn = $<HTMLInputElement>('lib-import');
  $('lib-import-btn').addEventListener('click', () => importIn.click());
  importIn.addEventListener('change', async () => {
    const f = importIn.files?.[0];
    if (f) openFromWorkoutFile(f.name, await f.text());
    importIn.value = '';
  });
  $('ed-save').addEventListener('click', () => {
    setPanel();
    void save();
  });
  $('ed-copy').addEventListener('click', () => {
    setPanel();
    session.duplicateModel();
    library.show('todo');
  });
  $('ed-restore').addEventListener('click', () => {
    setPanel();
    if (!session.restore()) return;
    o.log(`séance remise à faire : ${session.draft?.name}`);
    library.show('todo');
    o.onLibraryChange();
  });
  $('ed-ride').addEventListener('click', () => {
    if (!session.draft) return;
    if (session.draft.readOnly) return o.onRide(session.keyOf()!);
    const id = save();
    if (id) o.onRide(`lib:${id}`);
  });
  $('ed-export').addEventListener('click', () => {
    setPanel();
    if (session.draft) download(`${slug(session.draft.name)}.zwo`, toZwo(session.draft.name, session.draft.description, session.draft.blocks, session.draft.sport));
  });
  // Comme « Enregistrer » et « Exporter » : le menu « ⋯ » se referme sur le geste, la fenêtre d'envoi prend la place.
  $('ed-garmin').addEventListener('click', () => setPanel());
  $('ed-intervals').addEventListener('click', () => setPanel());
  $('ed-nolio').addEventListener('click', () => setPanel());
  setupGarminSend({ sender: new GarminSender({ port: o.garmin.port, ftp: o.readFtp, log: o.log }), workout: () => (session.draft ? workout() : undefined), button: $('ed-garmin') });
  const drafted = () => (session.draft ? workout() : undefined);
  setupPlatformSend({ id: 'intervals', name: 'intervals.icu', logo: 'icu', sender: new IntervalsSender({ port: o.intervals, log: o.log }), workout: drafted, button: $('ed-intervals') });
  setupPlatformSend({ id: 'nolio', name: 'Nolio', logo: 'nolio', sender: new NolioSender({ port: o.nolio, log: o.log }), workout: drafted, button: $('ed-nolio'), hideUntilConfigured: true });
  addEventListener('beforeunload', (e) => {
    if (isDirty()) e.preventDefault();
  });

  renderLibrary();
  renderShelf();
  placeBar();

  return {
    /** À appeler à chaque arrivée sur l'écran : ouvre la séance choisie dans l'application. */
    sync,
    /** À appeler quand la connexion du trainer ou la séance en cours change : « Rouler » en dépend. */
    refreshRide: () => renderRide(),
    /** À appeler quand la FTP ou le sport du garage change : les watts affichés et la bibliothèque en dépendent. */
    refresh() {
      // Un modèle en watts se relit avec la nouvelle FTP : la session le rouvre. Sinon on redessine seulement.
      if (!session.reopenModel()) {
        renderLibrary();
        if (session.draft) render();
      }
      renderShelf();
    },
    /**
     * Séances ou blocs changés depuis un autre appareil (synchronisation du compte). Une séance ouverte sans
     * modification suit la nouvelle version, ou laisse la place si elle a été supprimée ; un brouillon modifié reste
     * tel quel : l'enregistrer en fera la version la plus récente.
     */
    libraryChanged() {
      session.adoptLibraryChange();
      renderLibrary();
      renderShelf();
    },
  };
}
