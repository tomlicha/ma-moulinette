import { tr } from '../../shared/i18n/tr';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import './hud.css';
import type { Course, LiftState } from '../../domain/course/course';
import type { PendingJunction } from '../../domain/sim/journey';
import type { RideSnapshot } from '../../domain/sim/ride';
import { STEP_LABEL, type Workout } from '../../domain/workout/model';
import { profileShapes, type Zone } from '../../domain/workout/profile';
import { formatDistance, runZoneOf } from '../../domain/workout/scale';
import { PACE_ZONES } from '../../domain/run/pace-zones';
import type { WorkoutState } from '../../domain/workout/runner';
import { ZONES } from '../../domain/workout/zones';
import { formatDuration } from '../shared/duration';
import { formatPace } from '../../domain/run/pace';
import {
  findSeries,
  fmt1,
  junctionLabel,
  liftBanner,
  nextSummitM,
  profileWindow,
  repetitionAt,
  signed,
  upcoming,
  paceOnZoneBar,
  markPowerW,
  zoneLabel,
  kmh,
  paceGapS,
  paceOf,
  runStepLeft,
  thresholdSpeedMs,
  type Series,
  type UpcomingItem,
  type UpcomingStep,
} from './hud-model';

/** Tout ce que le HUD affiche ; une valeur absente s'affiche « – ». */
export interface HudInput {
  /** Puissance moyenne sur 3 s. */
  powerW?: number;
  /** Fenêtre de la moyenne de puissance affichée, en s (3 par défaut). */
  powerWindowS?: number;
  heartRateBpm?: number;
  /** « Z3 » : la zone cardiaque, si le coureur a importé les siennes. */
  heartRateZone?: string;
  cadenceRpm?: number;
  speedKmh?: number;
  /** Équilibre des jambes : présent dès qu'un capteur de puissance est connecté, `leftPct` quand il est sûr. */
  balance?: { leftPct?: number };
  /** Puissance moyenne depuis le début de la séance. */
  averagePowerW?: number;
  ftpW: number;
  ride?: { snapshot: RideSnapshot; climbM: number };
  /** `intensity` : multiplicateur des consignes en cours (1 = séance telle quelle). */
  workout?: {
    workout: Workout;
    state: WorkoutState;
    ftpW: number;
    intensity?: number;
    /** Séance de course : l'allure au seuil, en s/km ; les consignes sont alors des allures et `ftpW` l'unité de dessin. */
    thresholdPaceSPerKm?: number;
  };
  /** La séance qui attend le premier coup de pédale : la sortie ne se dit pas libre. */
  pending?: string | undefined;
  /** Message de la séance en cours (consigne du fichier), s'il y en a un à cet instant. */
  message?: string;
  /** Mode de résistance du trainer, s'il est piloté. */
  control?: 'erg' | 'sim';
  trainerConnected: boolean;
  heartRateConnected: boolean;
  /** Carrefour annoncé devant le cycliste, s'il y en a un. */
  junction?: PendingJunction;
  /**
   * Course à pied : l'allure prend la place de la puissance, les pas par minute celle des tours, la zone d'allure celle
   * de la zone de puissance (`cadenceRpm` porte alors les pas par minute). `trainerConnected` dit alors le tapis.
   */
  run?: { paceSPerKm?: number; zone?: { id: string; name: string }; thresholdRatio?: number };
}

/** Repère de mise en page du HUD : tout est placé en pixels de cette scène, puis mis à l'échelle de la vue. */
const REF_W = 1280;
const REF_H = 720;
/** Bout de la barre de zones, en fraction de FTP. */
const ZBAR_MAX = 1.5;
/** Plage cible affichée autour de la consigne ERG. */
const TARGET_BAND = 0.05;
/** Course à pied : plage affichée autour de l'allure visée, en part de la vitesse (± 2 %, environ ± 6 s/km). */
const RUN_BAND = 0.02;
const ROUTE_W = 744;
const ROUTE_H = 34;
/** Épaisseur de la barre de la montée en ascenseur, dans le bandeau du bas. */
const LIFT_BAR_H = 12;
const WO_W = 1112;
/** Bout de l'échelle des blocs de puissance de la liste « À suivre », en fraction de FTP. */
const UP_MAX = 1.5;
/** Éléments de la liste « À suivre » : 4 sur grand écran ; sur téléphone couché, 3 si la vue fait au moins COMPACT_TALL_PX de haut, sinon 2. */
const UP_ITEMS = 4;
const UP_ITEMS_COMPACT_TALL = 3;
const UP_ITEMS_COMPACT = 2;
const COMPACT_TALL_PX = 380;
/** Téléphone couché : même condition que les feuilles de style des autres écrans. */
/** Côté de l'écran où se trouve l'encoche d'un téléphone couché : tourné dans le sens antihoraire (90°), elle est à gauche ; à 270°, à droite. */
function notchSide(): 'left' | 'right' | '' {
  const angle = screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0;
  return angle === 90 ? 'left' : angle === 270 || angle === -90 ? 'right' : '';
}

/** Échelle des widgets dans la scène (hud.css, --hud-k), taille des libellés en pixels de scène, et leur minimum à l'écran. */
const HUD_K = 0.9;
const LABEL_PX = 16;
const MIN_LABEL_PX = 12;
const PHONE_QUERY = '(pointer: coarse) and (orientation: landscape) and (max-height: 600px)';
/** Échelle plancher de la scène sur téléphone : les libellés de 16 px y font 12 px réels. */
const COMPACT_SCALE = 0.75;
const WO_H = 42;
const SVG_NS = 'http://www.w3.org/2000/svg';

// Gabarit statique : aucune donnée de l'utilisateur ici (nom de séance compris), tout passe ensuite par textContent.
const TEMPLATE = `
<div class="hud-stage">
  <section class="hud-p hud-left">
    <div class="col" style="gap:6px" data-when="ride">
      <div class="title" data-h="routeName"></div>
      <div class="lab" style="margin-bottom:4px" data-h="kind">${tr('Sortie libre')}</div>
      <div class="row"><span class="lab">${tr('Temps')}</span><span class="n" style="font-size:26px" data-h="time">–</span></div>
      <div class="row"><span class="lab">${tr('Distance')}</span><span class="n" style="font-size:26px"><span data-h="dist">–</span> <span class="u">km</span></span></div>
      <div class="row"><span class="lab">${tr('Dénivelé')}</span><span class="n" style="font-size:26px"><span data-h="climb">–</span> <span class="u">m</span></span></div>
    </div>
    <div class="col" style="gap:6px" data-when="workout">
      <div class="lab" data-h="stepName">–</div>
      <div style="display:flex; align-items:baseline; gap:8px"><span class="n" style="font-size:64px; font-weight:700; white-space:nowrap" data-h="stepLeft">–</span><span class="lab">${tr('restant')}</span></div>
      <div class="hud-prog"><i class="hud-fill" data-h="stepProg"></i></div>
      <div class="col lab" style="white-space:nowrap"><span data-h="stepDone">–</span><span data-h="stepCadence"></span></div>
      <div class="hud-next" aria-label="${tr('Paliers à venir')}">
        <div class="hud-next-head"><span data-h="upTitle"></span><span data-h="upInfo"></span></div>
        <div style="display:grid; grid-template-columns:minmax(0,1fr); align-items:start" data-h="upStack"><div class="hud-next-list" style="grid-area:1/1" data-h="upList"></div></div>
      </div>
      <div class="hud-wo-controls" data-h="controls"></div>
    </div>
  </section>

  <section class="hud-p hud-center">
    <div class="hud-power">
      <div class="hud-top">
        <span class="hud-big">
          <span class="n hud-power-main" data-h="power">–</span><span class="unit" data-h="powerUnit">W</span>
          <span class="hud-goal" data-when="workout"><i aria-hidden="true">→</i><span class="n hud-zfg" data-h="target">–</span><span class="u" data-h="targetUnit">W</span></span>
        </span>
        <span class="hud-tags">
          <span class="hud-pill" data-h="zone" data-when="not-workout">–</span>
          <span class="hud-pill" data-h="woZone" data-when="workout">–</span><span class="hud-chip" data-h="woChip" data-when="workout">ERG</span>
        </span>
      </div>
      <div class="hud-sub lab">
        <span class="hud-power-lab" data-h="powerLab">${tr('Puissance 3 s')}</span>
        <span class="hud-wo-avg" data-when="workout">${tr('moy.')} <span data-h="woAvg">–</span> W</span>
        <span data-when="not-workout"><span data-h="pctFtp">–</span> <span data-h="pctLab">${tr('% de la FTP')}</span></span>
        <span class="hud-wo-line" data-when="workout"><span>${tr('écart')} <span data-h="delta">–</span> <span data-h="deltaUnit">W</span></span><span data-h="range"></span></span>
      </div>
    </div>
    <div class="hud-metrics">
      <div class="col"><span class="lab">${tr('FC')}<span data-h="hrZone"></span></span><span class="n" data-h="hr">–</span><span class="u">bpm</span></div>
      <div class="col"><span class="lab">${tr('Cadence')}</span><span class="n" data-h="cad">–</span><span class="u" data-h="cadUnit">${tr('rpm')}</span></div>
      <div class="col hud-speed"><span class="lab">${tr('Vitesse')}</span><span class="n" data-h="speed">–</span><span class="u">km/h</span></div>
      <div class="col hud-balance" data-h="balanceCol" hidden><span class="lab">${tr('G / D')}</span><span class="n" data-h="balance">–</span><span class="u">%</span></div>
    </div>
    <div class="hud-zbar" data-h="zbar"></div>
  </section>

  <section class="hud-p hud-bottom">
    <div data-when="ride" style="display:flex; align-items:center; gap:24px">
      <div class="col" style="width:120px; flex:none">
        <span class="lab" data-h="gradeLab">${tr('Pente')}</span>
        <span class="n hud-grade"><span data-h="grade">–</span> <span data-h="gradeUnit">%</span></span>
      </div>
      <div class="col" style="gap:4px; width:${ROUTE_W}px; flex:none">
        <div class="row lab"><span data-h="routeInfo"></span><span style="color:var(--hud-fg); font-weight:600" data-h="summit"></span></div>
        <svg data-h="routeSvg" width="${ROUTE_W}" height="${ROUTE_H}" viewBox="0 0 ${ROUTE_W} ${ROUTE_H}" aria-hidden="true"></svg>
      </div>
      <div class="col" style="gap:6px; align-items:flex-end; flex:1; min-width:0">
        <span class="hud-chip" data-h="control"></span>
        <span class="hud-dots"><span><b data-h="dotTrainer">●</b> <span data-h="dotTrainerLab">${tr('Home trainer')}</span></span><span><b data-h="dotHr">●</b> ${tr('Cardio')}</span></span>
      </div>
    </div>
    <div data-when="workout" class="col" style="gap:6px">
      <div class="row hud-wo-head">
        <span class="hud-wo-name" data-h="woName"></span>
        <span class="lab" data-h="woTime"></span>
        <span class="lab" style="white-space:nowrap">${tr('fin dans')} <span style="color:var(--hud-fg); font-weight:600" data-h="woLeft"></span></span>
      </div>
      <svg data-h="woSvg" width="${WO_W}" height="${WO_H}" viewBox="0 0 ${WO_W} ${WO_H}" preserveAspectRatio="none" role="img" aria-label="${tr('Profil de la séance')}"></svg>
    </div>
  </section>

  <section class="hud-p hud-follow" id="follow" aria-label="${tr('Suivi')}" hidden></section>

  <section class="hud-p hud-message" data-h="message" role="status" hidden></section>
  <section class="hud-p hud-junction" data-h="junction" role="group" aria-label="${tr('Carrefour')}" hidden></section>
</div>`;

const svgEl = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent?: Element) => {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  parent?.append(n);
  return n;
};
const fmtTime = (s: number) => formatDuration(Math.floor(s));

const hEl = (tag: string, cls: string, text?: string) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

/** Une ligne de la liste « À suivre » : bloc de la couleur de zone, long comme l'intensité, puis la durée. */
/** `pace` : séance de course, l'allure d'une consigne (en unités de dessin) ; sinon des watts. */
function upRow(s: UpcomingStep, ftpW: number, cls: string, pace?: (w: number) => string) {
  const free = s.fromW === undefined || s.toW === undefined;
  const ramp = !free && s.fromW !== s.toW && !s.targetRange;
  const band = !free && s.targetRange;
  const row = hEl('div', ['hud-up', cls, ramp ? 'ramp' : '', band ? 'band' : '', free ? 'free' : ''].filter(Boolean).join(' '));
  row.dataset.z = s.zoneFrom;
  if (ramp) {
    row.style.setProperty('--z-from', `var(--h${s.zoneFrom})`);
    row.style.setProperty('--z-to', `var(--h${s.zoneTo})`);
  }
  const frac = free ? 0 : Math.min(1, Math.max(s.fromW!, s.toW!) / (ftpW * UP_MAX));
  const v = (w: number) => (pace ? pace(w) : String(w));
  const pw = hEl('span', 'hud-up-pw', free ? tr('libre') : band ? `${v(s.fromW!)}–${v(s.toW!)}${pace ? '' : ' W'}` : ramp ? `${v(s.fromW!)}→${v(s.toW!)}` : v(s.fromW!));
  if (!free && !ramp && !band) pw.append(hEl('small', '', pace ? '/km' : 'W'));
  pw.style.width = `calc(66px + (100% - 66px) * ${frac.toFixed(3)})`;
  const track = hEl('span', 'hud-up-track');
  track.append(pw);
  row.append(track, hEl('span', 'hud-up-dur', s.distanceM !== undefined ? formatDistance(s.distanceM) : s.durationS < 60 ? `${s.durationS} s` : fmtTime(s.durationS)));
  return row;
}

/** Un élément de la liste « À suivre » : un palier, ou une série d'intervalles en un cadre. `k` : son rang dans la liste. */
function upItem(it: UpcomingItem, k: number, ftpW: number, pace?: (w: number) => string) {
  const cls = `f${k + 1}`;
  if (it.kind === 'step') return upRow(it.step, ftpW, k === 0 ? `${cls} first` : cls, pace);
  const g = hEl('div', `hud-up-grp ${cls}`);
  const rows = hEl('div', 'hud-up-rows');
  rows.append(...it.steps.map((x, i) => upRow(x, ftpW, it.nextIs === i ? 'first' : '', pace)));
  const n = hEl('div', 'hud-up-x');
  n.setAttribute('aria-label', tr('Répétition {rep} sur {reps}', { rep: it.rep, reps: it.reps }));
  const b = hEl('b', '', String(it.rep));
  b.append(hEl('i', '', `/${it.reps}`));
  n.append(hEl('small', '', tr('rép.')), b);
  g.append(rows, n);
  return g;
}

/**
 * HUD de la sortie (docs/design/hud.md) : parcours ou palier à gauche, puissance et mesures du cycliste au centre,
 * profil du parcours ou de la séance en bas. Ne fait qu'afficher : l'état vient de `update`.
 */
export class RideHud {
  private readonly nodes = new Map<string, HTMLElement | SVGElement>();
  private readonly mark: HTMLElement;
  private readonly band: HTMLElement;
  private readonly route: {
    relief: SVGPathElement;
    done: SVGPathElement;
    line: SVGPathElement;
    clip: SVGRectElement;
    summit: SVGLineElement;
    cursor: SVGLineElement;
    dot: SVGCircleElement;
    /** Profil dessiné, la route qu'il montre (`roadAt`) et le pas de 4 m du dernier calcul du sommet. */
    win?: ReturnType<typeof profileWindow>;
    road?: string;
    step: number;
    toSummit?: number;
  };
  /** Appelée quand le cycliste choisit une route au carrefour (touche du HUD) : `index` dans `PendingJunction.options`. */
  onChoose?: (index: number) => void;
  private junctionKey = '';
  private wo?: { key: string; shapes: SVGPathElement[]; cursor: SVGLineElement };
  private series?: { workout: Workout; list: Series[] };
  private upKey = '';
  /** Ce qui a servi à réserver la hauteur de la liste « À suivre » (`sizeUpcoming`). */
  private upSize?: { workout: Workout; max: number };
  private upMax = UP_ITEMS;

  /** Emplacement des commandes de la séance (intensité, pause, bloc suivant), en bas de l'encart de séance. */
  get controlsSlot(): HTMLElement {
    return this.node('controls');
  }

  constructor(
    private readonly root: HTMLElement,
    private readonly routeDef: Course,
    opts: { flat?: boolean } = {},
  ) {
    root.classList.add('hud');
    root.classList.toggle('flat', !!opts.flat);
    root.dataset.mode = 'ride';
    root.innerHTML = TEMPLATE;
    root.querySelectorAll<HTMLElement>('[data-h]').forEach((n) => this.nodes.set(n.dataset.h!, n));

    this.text('routeName', routeDef.name);
    this.text('routeInfo', routeDef.name);

    // Barre de zones : un segment par zone, largeur proportionnelle à sa plage de FTP.
    const zbar = this.node('zbar');
    const segs = document.createElement('div');
    segs.className = 'segs';
    ZONES.forEach((z, i) => {
      const hi = Math.min(ZONES[i + 1]?.from ?? ZBAR_MAX, ZBAR_MAX);
      const s = document.createElement('span');
      s.style.flex = `${hi - z.from} 0 0`;
      s.style.background = `var(--h${z.id})`;
      segs.append(s);
    });
    this.band = Object.assign(document.createElement('div'), { className: 'band' });
    this.band.dataset.when = 'workout';
    this.mark = Object.assign(document.createElement('div'), { className: 'mark' });
    zbar.append(segs, this.band, this.mark);

    // Profil de la route sous le cycliste, en entier, avec un point qui avance dessus (`drawRoute`).
    const svg = this.node('routeSvg');
    const clipId = `hud-route-${Math.random().toString(36).slice(2, 8)}`;
    const clip = svgEl('rect', { x: 0, y: 0, width: 0, height: ROUTE_H }, svgEl('clipPath', { id: clipId }, svgEl('defs', {}, svg)));
    this.route = {
      relief: svgEl('path', { d: '', class: 'relief' }, svg),
      done: svgEl('path', { d: '', class: 'relief-done', 'clip-path': `url(#${clipId})` }, svg),
      line: svgEl('path', { d: '', class: 'relief-line' }, svg),
      clip,
      summit: svgEl('line', { y1: 0, y2: ROUTE_H, class: 'summit' }, svg),
      cursor: svgEl('line', { y1: 0, y2: ROUTE_H, class: 'cursor' }, svg),
      dot: svgEl('circle', { r: 5, class: 'dot' }, svg),
      step: -1,
    };
    this.drawRoute(0);

    // Le HUD est mis en page dans une scène de 1280 × 720 : on l'ajuste à la fenêtre (le plus grand 16:9 qui y tient) et on la centre.
    // Téléphone couché : la hauteur manque. La scène ne descend pas sous COMPACT_SCALE, quitte à déborder de la fenêtre ;
    // les panneaux, calés sur les bords, passent en version compacte (hud.css, `.hud.compact`).
    const phone = matchMedia(PHONE_QUERY);
    const fit = () => {
      const w = root.clientWidth;
      const h = root.clientHeight;
      const compact = phone.matches;
      root.classList.toggle('compact', compact);
      // Seul le côté de l'encoche a besoin de la zone sûre : de l'autre côté, les panneaux et boutons vont au bord (hud.css, sortie.css).
      document.documentElement.dataset.notch = compact ? notchSide() : '';
      this.upMax = !compact ? UP_ITEMS : h >= COMPACT_TALL_PX ? UP_ITEMS_COMPACT_TALL : UP_ITEMS_COMPACT;
      const s = Math.max(Math.min(w / REF_W, h / REF_H), compact ? COMPACT_SCALE : 0);
      root.style.setProperty('--hud-s', String(s));
      // L'encart des coureurs et de la carte (sortie.css) grandit avec le HUD au-delà de 1280 × 720, sans jamais rétrécir.
      document.documentElement.style.setProperty('--near-s', String(Math.max(1, s)));
      // Petite fenêtre d'ordinateur (portable 1024 × 640) : les widgets, à 90 % de la scène, auraient des libellés de
      // 16 px de scène sous 12 px à l'écran. On les grossit jusqu'à 100 % pour garder 12 px. Téléphone : `.hud.compact`.
      if (compact) root.style.removeProperty('--hud-k');
      else root.style.setProperty('--hud-k', String(Math.min(1, Math.max(HUD_K, MIN_LABEL_PX / (LABEL_PX * s)))));
      root.style.setProperty('--hud-x', `${(w - REF_W * s) / 2}px`);
      root.style.setProperty('--hud-y', `${(h - REF_H * s) / 2}px`);
      // Marges autour de la scène centrée, en pixels de scène : les panneaux s'en servent pour se caler sur les bords de la fenêtre.
      root.style.setProperty('--hud-ox', `${(w / s - REF_W) / 2}px`);
      root.style.setProperty('--hud-oy', `${(h / s - REF_H) / 2}px`);
      // Boîte du HUD asymétrique (zone sûre d'un seul côté) : le bloc central et le message restent au milieu de l'écran, au-dessus du cycliste.
      const box = root.getBoundingClientRect();
      root.style.setProperty('--hud-cx', `${compact ? (box.left + w / 2 - innerWidth / 2) / s : 0}px`);
    };
    new ResizeObserver(fit).observe(root);
    phone.addEventListener('change', fit);
    screen.orientation?.addEventListener('change', fit);
    fit();
  }

  update(i: HudInput) {
    // Avant le départ, la mise en page de la sortie libre s'affiche déjà, valeurs en « – » : le HUD ne saute pas au démarrage.
    const mode = i.workout ? 'workout' : 'ride';
    if (this.root.dataset.mode !== mode) this.root.dataset.mode = mode;

    this.text('kind', i.pending ? tr('Séance : {pending}', { pending: i.pending }) : tr('Sortie libre'));

    // Centre : puissance et mesures du cycliste, ou allure et mesures du coureur à pied.
    const p = i.powerW;
    const run = i.run;
    const sport = run ? 'run' : 'bike';
    if (this.root.dataset.sport !== sport) this.root.dataset.sport = sport;
    this.text('powerLab', run ? tr('Allure') : tr('Puissance {n} s', { n: i.powerWindowS ?? 3 }));
    this.text('powerUnit', run ? '/km' : 'W');
    this.text('cadUnit', run ? tr('pas/min') : 'rpm');
    this.text('pctLab', run ? tr('% du seuil') : tr('% de la FTP'));
    this.text('dotTrainerLab', run ? tr('Tapis') : tr('Home trainer'));
    this.text('hr', i.heartRateBpm === undefined ? '–' : String(Math.round(i.heartRateBpm)));
    this.text('hrZone', i.heartRateZone ? ` · ${i.heartRateZone}` : '');
    this.text('cad', i.cadenceRpm === undefined ? '–' : String(Math.round(i.cadenceRpm)));
    this.node('balanceCol').hidden = !i.balance;
    const left = i.balance?.leftPct === undefined ? undefined : Math.round(i.balance.leftPct);
    this.text('balance', left === undefined ? '–' : `${left}/${100 - left}`);
    const speed = i.speedKmh === undefined ? '–' : fmt1(i.speedKmh);
    this.text('speed', speed);
    this.text('woAvg', i.averagePowerW === undefined ? '–' : String(i.averagePowerW));
    if (run) {
      this.text('power', run.paceSPerKm === undefined ? '–' : formatPace(run.paceSPerKm));
      this.zone('zone', run.zone?.id ?? '', run.zone?.name ?? '–');
      this.text('pctFtp', run.thresholdRatio === undefined ? '–' : String(Math.round(run.thresholdRatio * 100)));
      this.mark.style.left = this.pct(paceOnZoneBar(run.thresholdRatio ?? 0), 1);
    } else {
      this.text('power', p === undefined ? '–' : String(p));
      const live = p === undefined ? undefined : zoneLabel(p, i.ftpW);
      this.zone('zone', live?.id ?? '', live?.label ?? '–');
      this.text('pctFtp', p === undefined ? '–' : String(Math.round((p / i.ftpW) * 100)));
      const target = i.workout && !i.workout.state.targetRangeW ? i.workout.state.targetW : undefined;
      this.mark.style.left = this.pct(markPowerW(p ?? 0, target), i.ftpW);
    }

    // Gauche et bas : sortie libre.
    if (!i.ride && !i.workout) this.resetRide();
    if (i.ride && !i.workout) {
      const s = i.ride.snapshot;
      this.text('time', fmtTime(s.elapsedS));
      this.text('dist', fmt1(s.distanceM / 1000));
      this.text('climb', `+${Math.round(i.ride.climbM)}`);
      this.text('grade', signed(s.gradePct, 1));
      this.drawRoute(s.distanceM);
    }
    this.updateJunction(i.junction);
    this.text('message', i.workout ? (i.message ?? '') : '');
    this.node('message').hidden = !i.workout || !i.message;
    this.text('control', i.control === 'erg' ? 'ERG' : i.control === 'sim' ? 'SIM' : '');
    this.node('control').hidden = !i.control;
    this.node('dotTrainer').classList.toggle('on', i.trainerConnected);
    this.node('dotHr').classList.toggle('on', i.heartRateConnected);

    // Gauche, centre et bas : séance.
    if (i.workout) this.updateWorkout(i.workout, p, i.run?.paceSPerKm);
  }

  /**
   * Panneau du carrefour : une grosse touche par route (flèche, nom, longueur, pente, montée), la route retenue en
   * surbrillance. Les touches se reconstruisent seulement quand le carrefour change ; ensuite on ne met à jour que
   * la distance et la sélection.
   */
  private updateJunction(j: PendingJunction | undefined) {
    const panel = this.node('junction');
    panel.hidden = !j;
    if (!j) {
      this.junctionKey = '';
      return;
    }
    const key = `${j.nodeId}:${j.options.map((o) => o.edgeId).join(',')}`;
    if (key !== this.junctionKey) {
      this.junctionKey = key;
      panel.replaceChildren();
      const head = document.createElement('div');
      head.className = 'hud-junction-head';
      const title = Object.assign(document.createElement('span'), { textContent: tr('Carrefour') });
      const dist = document.createElement('span');
      dist.dataset.role = 'dist';
      const hint = Object.assign(document.createElement('span'), { className: 'hud-junction-hint', textContent: tr('← → pour choisir') });
      hint.dataset.role = 'hint';
      head.append(title, dist, hint);
      const row = document.createElement('div');
      row.className = 'hud-junction-opts';
      j.options.forEach((o, idx) => {
        const l = junctionLabel(o);
        // La montée est dans son propre élément : le téléphone la laisse à la carte de l'encart (hud.css).
        const meta = Object.assign(document.createElement('span'), { className: 'meta' });
        meta.append(Object.assign(document.createElement('span'), { className: 'm-base', textContent: l.base }), Object.assign(document.createElement('span'), { className: 'm-climb', textContent: l.climb }));
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'hud-junction-opt';
        b.dataset.i = String(idx);
        b.append(
          Object.assign(document.createElement('span'), { className: 'arrow', textContent: l.arrow }),
          Object.assign(document.createElement('span'), { className: 'nm', textContent: l.name }),
          meta,
        );
        b.addEventListener('click', () => this.onChoose?.(idx));
        row.append(b);
      });
      panel.append(head, row);
    }
    panel.querySelector<HTMLElement>('[data-role="dist"]')!.textContent = tr('dans {n} m', { n: Math.max(0, Math.round(j.distanceM / 10) * 10) });
    // Séance de groupe : seul le créateur choisit, et jusqu'à un peu avant le carrefour ; les autres voient la route du groupe.
    const open = !j.group || (j.group.decides && !j.group.closed);
    const hintEl = panel.querySelector<HTMLElement>('[data-role="hint"]')!;
    hintEl.toggleAttribute('data-group', !!j.group); // sur téléphone, l'indication du groupe reste dite (hud.css)
    hintEl.parentElement?.toggleAttribute('data-group', !!j.group);
    hintEl.textContent = !j.group ? tr('← → pour choisir') : j.group.fixed ? tr('En balade, pas de choix') : j.group.decides ? (j.group.closed ? tr('Choix verrouillé') : tr('Tu choisis pour le groupe')) : tr('Le créateur du groupe choisit');
    panel.querySelectorAll<HTMLButtonElement>('.hud-junction-opt').forEach((b) => {
      const on = Number(b.dataset.i) === j.selected;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
      b.disabled = !open;
    });
  }

  /**
   * Dans un ascenseur, le bas du HUD change de sens : l'altitude à la place de la pente (elle est nulle), la montée en
   * barre de progression à la place du profil (la route fait 20 m), et le temps qui reste avant l'arrivée.
   */
  private drawLift(lift: LiftState) {
    const r = this.route;
    const t = liftBanner(lift);
    if (r.road !== 'lift') {
      r.road = 'lift';
      r.win = undefined;
      this.text('gradeLab', t.label);
      this.text('gradeUnit', t.unit);
      this.text('routeInfo', t.info);
      const y0 = ROUTE_H / 2 - LIFT_BAR_H / 2;
      const bar = `M0 ${y0}H${ROUTE_W}V${y0 + LIFT_BAR_H}H0Z`;
      r.relief.setAttribute('d', bar);
      r.done.setAttribute('d', bar);
      r.line.setAttribute('d', '');
      r.summit.style.display = 'none';
      r.step = -1;
    }
    const x = lift.progress * ROUTE_W;
    this.text('grade', t.value);
    this.text('summit', t.right);
    r.clip.setAttribute('width', String(x));
    this.line(r.cursor, x);
    r.dot.setAttribute('cx', String(x));
    r.dot.setAttribute('cy', String(ROUTE_H / 2));
  }

  /** Sortie pas encore démarrée : tirets et position au départ du parcours. */
  private resetRide() {
    for (const k of ['time', 'dist', 'climb', 'grade']) this.text(k, '–');
    this.drawRoute(0);
  }

  /** Le parcours a changé (entre deux sorties) : nouveau nom, profil à redessiner. */
  refreshRoute() {
    this.text('routeName', this.routeDef.name);
    this.text('routeInfo', this.routeDef.name);
    this.route.road = undefined;
  }

  /**
   * Dessine le profil d'altitude de la route entière sous `distanceM` (de carrefour à carrefour : le col au complet), le
   * prochain sommet s'il est sur cette route, et place le cycliste. Le profil reste en place et seul le point avance ; il
   * n'est redessiné qu'en changeant de route (`r.road`). Le prochain sommet se recalcule tous les 4 m.
   */
  private drawRoute(distanceM: number) {
    const r = this.route;
    const lift = this.routeDef.liftAt?.(distanceM);
    if (lift) return this.drawLift(lift);
    if (r.road === 'lift') {
      // Sorti de l'ascenseur : la pente et le nom du parcours reviennent.
      this.text('gradeLab', tr('Pente'));
      this.text('gradeUnit', '%');
      this.text('routeInfo', this.routeDef.name);
      r.summit.style.display = '';
    }
    const road = this.routeDef.roadAt?.(distanceM);
    const roadKey = road ? `${road.startM}|${road.lengthM}` : '';
    const step = Math.floor(distanceM / 4);
    if (roadKey !== r.road || !r.win) {
      r.road = roadKey;
      const win = road
        ? profileWindow(this.routeDef, road.startM, ROUTE_W, ROUTE_H, road.lengthM, 0, road.lengthM / Math.ceil(road.lengthM / 20))
        : profileWindow(this.routeDef, distanceM, ROUTE_W, ROUTE_H);
      r.win = win;
      r.relief.setAttribute('d', win.area);
      r.done.setAttribute('d', win.area);
      r.line.setAttribute('d', win.line);
      r.step = -1;
    }
    if (step !== r.step) {
      r.step = step;
      r.toSummit = nextSummitM(this.routeDef, distanceM);
      this.text('summit', r.toSummit === undefined ? '' : tr('sommet dans {n} km', { n: fmt1(r.toSummit / 1000) }));
    }
    const win = r.win;
    const x = win.x(distanceM);
    r.clip.setAttribute('width', String(x));
    this.line(r.cursor, x);
    r.dot.setAttribute('cx', String(x));
    r.dot.setAttribute('cy', String(win.y(this.routeDef.altitudeAt(distanceM))));
    const at = r.toSummit === undefined ? undefined : distanceM + r.toSummit;
    if (at === undefined || at > win.endM) r.summit.style.display = 'none';
    else this.line(r.summit, win.x(at));
  }

  private updateWorkout(input: NonNullable<HudInput['workout']>, p: number | undefined, paceNow?: number) {
    if (input.thresholdPaceSPerKm !== undefined) return this.updateRunWorkout(input, input.thresholdPaceSPerKm, paceNow);
    const { workout, state: s, ftpW, intensity = 1 } = input;
    this.text('targetUnit', 'W');
    this.text('deltaUnit', 'W');
    const band = s.targetRangeW !== undefined;
    const free = s.targetW === undefined && !band;
    const fresh = this.series?.workout !== workout;
    if (fresh) this.series = { workout, list: findSeries(workout.steps) };
    const r = repetitionAt(this.series!.list, s.stepIndex);
    this.text(
      'stepName',
      r ? tr('{n} · rép. {rep} / {reps}', { n: STEP_LABEL[s.step.kind], rep: r.rep, reps: r.reps }) : `${STEP_LABEL[s.step.kind]} · ${s.stepIndex + 1} / ${workout.steps.length}`,
    );
    this.stepLeft(fmtTime(s.stepRemainingS));
    this.text('stepDone', `${fmtTime(s.stepElapsedS)} / ${fmtTime(s.step.durationS)}`);
    this.text('stepCadence', s.step.cadenceRpm !== undefined ? tr('cadence {rpm} rpm', { rpm: `${s.step.cadenceRpm}${s.step.cadenceRpmTo !== undefined ? `–${s.step.cadenceRpmTo}` : ''}` }) : '\u00a0');
    const targetCenterW = band ? (s.targetRangeW!.fromW + s.targetRangeW!.toW) / 2 : s.targetW;
    const z = zoneLabel(targetCenterW ?? p ?? 0, ftpW);
    const prog = this.node('stepProg');
    prog.style.width = `${Math.min(100, (s.stepElapsedS / (s.step.durationS || 1)) * 100)}%`;
    prog.dataset.z = z.id;

    this.text('target', free ? tr('libre') : band ? `${s.targetRangeW!.fromW}–${s.targetRangeW!.toW}` : String(s.targetW));
    this.node('targetUnit').hidden = free;
    this.node('target').dataset.z = free ? '' : z.id;
    this.node('target').classList.toggle('long', band);
    this.zone('woZone', free && p === undefined ? '' : z.id, free && p === undefined ? '–' : z.label);
    const delta = band && p !== undefined
      ? p < s.targetRangeW!.fromW ? signed(p - s.targetRangeW!.fromW) : p > s.targetRangeW!.toW ? signed(p - s.targetRangeW!.toW) : tr('dans la plage')
      : free || p === undefined ? '–' : signed(p - s.targetW!);
    this.text('delta', delta);
    this.node('deltaUnit').hidden = band && p !== undefined && p >= s.targetRangeW!.fromW && p <= s.targetRangeW!.toW;
    this.text('range', free ? tr('palier libre') : band ? tr('cible {fromW}–{toW} W', { fromW: s.targetRangeW!.fromW, toW: s.targetRangeW!.toW }) : tr('plage {n}–{n2} W', { n: Math.round(s.targetW! * (1 - TARGET_BAND)), n2: Math.round(s.targetW! * (1 + TARGET_BAND)) }));
    this.text('woChip', band ? tr('PLAGE') : 'ERG');
    this.node('woChip').hidden = free;
    this.band.hidden = free;
    if (band) {
      this.band.style.left = this.pct(s.targetRangeW!.fromW, ftpW);
      this.band.style.width = `${((s.targetRangeW!.toW - s.targetRangeW!.fromW) / (ftpW * ZBAR_MAX)) * 100}%`;
    } else if (!free) {
      this.band.style.left = this.pct(s.targetW! * (1 - TARGET_BAND), ftpW);
      this.band.style.width = `${((s.targetW! * 2 * TARGET_BAND) / (ftpW * ZBAR_MAX)) * 100}%`;
    }

    this.text('woName', workout.name);
    this.text('woTime', `${fmtTime(s.elapsedS)} / ${fmtTime(s.totalS)}`);
    this.text('woLeft', fmtTime(s.totalS - s.elapsedS));
    this.drawUpcoming(s, ftpW, intensity, fresh);
    this.drawWorkout(workout, ftpW);
    const x = (s.elapsedS / (s.totalS || 1)) * WO_W;
    this.line(this.wo!.cursor, x);
    this.wo!.shapes.forEach((sh, k) => sh.classList.toggle('past', k < s.stepIndex));
  }

  /**
   * Séance de course (docs/design/course-a-pied.md, « Séances en allure ») : la cible est une allure, avec la vitesse à
   * régler sur la bande ; le décompte est en mètres sur un palier à la distance ; l'écart se lit en s/km. Pas d'ERG : le
   * coureur règle son tapis, l'annonce du palier suivant (le message) le prévient.
   */
  private updateRunWorkout({ workout, state: s, ftpW, intensity = 1 }: NonNullable<HudInput['workout']>, thresholdPace: number, paceNow: number | undefined) {
    const fresh = this.series?.workout !== workout;
    if (fresh) this.series = { workout, list: findSeries(workout.steps) };
    const r = repetitionAt(this.series!.list, s.stepIndex);
    this.text('stepName', r ? tr('{n} · rép. {rep} / {reps}', { n: STEP_LABEL[s.step.kind], rep: r.rep, reps: r.reps }) : `${STEP_LABEL[s.step.kind]} · ${s.stepIndex + 1} / ${workout.steps.length}`);
    const left = runStepLeft(s);
    this.stepLeft(left.left);
    this.text('stepDone', left.done);
    const target = s.targetSpeedMs;
    const free = target === undefined;
    this.text('stepCadence', free ? tr('à ton allure') : tr('bande à {target}', { target: kmh(target) }));
    const thr = thresholdSpeedMs(thresholdPace);
    const ratio = free ? undefined : target / thr;
    const zid = ratio === undefined ? '' : runZoneOf(ratio);
    const zname = zid ? `Z${zid.slice(1)} · ${PACE_ZONES.find((z) => z.id === zid)!.name}` : '–';
    const prog = this.node('stepProg');
    prog.style.width = `${Math.min(100, (s.stepElapsedS / (s.step.durationS || 1)) * 100)}%`;
    prog.dataset.z = zid;
    this.text('target', free ? tr('libre') : paceOf(target));
    this.text('targetUnit', '/km');
    this.node('targetUnit').hidden = free;
    this.node('target').dataset.z = zid;
    this.node('target').classList.remove('long');
    this.zone('woZone', zid, zname);
    const gap = paceGapS(paceNow, target);
    this.text('delta', gap === undefined ? '–' : signed(gap));
    this.text('deltaUnit', 's/km');
    this.node('deltaUnit').hidden = gap === undefined;
    this.text('range', free ? tr('palier libre') : tr('plage {n}–{n2}', { n: paceOf(target * (1 + RUN_BAND)), n2: paceOf(target * (1 - RUN_BAND)) }));
    this.node('woChip').hidden = true;
    this.band.hidden = free;
    if (ratio !== undefined) {
      const lo = paceOnZoneBar(ratio * (1 - RUN_BAND));
      const hi = paceOnZoneBar(ratio * (1 + RUN_BAND));
      this.band.style.left = this.pct(lo, 1);
      this.band.style.width = `${((hi - lo) / ZBAR_MAX) * 100}%`;
    }
    this.text('woName', workout.name);
    this.text('woTime', `${fmtTime(s.elapsedS)} / ${fmtTime(s.totalS)}`);
    this.text('woLeft', fmtTime(s.totalS - s.elapsedS));
    const pace = (w: number) => paceOf((w / ftpW) * thr);
    this.drawUpcoming(s, ftpW, intensity, fresh, { pace, zoneFn: runZoneOf });
    this.drawWorkout(workout, ftpW, runZoneOf);
    const x = (s.elapsedS / (s.totalS || 1)) * WO_W;
    this.line(this.wo!.cursor, x);
    this.wo!.shapes.forEach((sh, k) => sh.classList.toggle('past', k < s.stepIndex));
  }

  /** Liste « À suivre » : reconstruite au changement de palier (elle glisse alors vers le haut), sinon seul l'en-tête bouge. */
  private drawUpcoming(s: WorkoutState, ftpW: number, intensity: number, fresh: boolean, run?: { pace: (w: number) => string; zoneFn: (f: number) => Exclude<Zone, 'free'> }) {
    const { workout, list: series } = this.series!;
    const { items, rest } = upcoming(workout.steps, series, s.stepIndex, ftpW, intensity, this.upMax, run?.zoneFn);
    this.text('upTitle', items.length ? tr('À suivre') : tr('Dernier palier'));
    this.text('upInfo', `${rest > 0 ? `+ ${rest} · ` : ''}${tr('fin dans {time}', { time: fmtTime(s.totalS - s.elapsedS) })}`);
    const key = `${s.stepIndex}|${ftpW}|${intensity}|${this.upMax}`;
    if (!fresh && key === this.upKey) return;
    const animate = !fresh && this.upKey.split('|')[0] !== String(s.stepIndex);
    this.upKey = key;
    const list = this.node('upList');
    list.replaceChildren(...items.map((it, k) => upItem(it, k, ftpW, run?.pace)));
    this.sizeUpcoming(ftpW, intensity, run);
    if (animate) {
      list.classList.remove('enter');
      void list.offsetWidth; // relance l'animation
      list.classList.add('enter');
    }
  }

  /**
   * Le panneau du palier garde la même taille d'un bout à l'autre de la séance : derrière la liste affichée, des copies
   * invisibles de chaque forme qu'elle prendra (séries et paliers seuls) lui réservent la hauteur de la plus haute.
   */
  private sizeUpcoming(ftpW: number, intensity: number, run?: { pace: (w: number) => string; zoneFn: (f: number) => Exclude<Zone, 'free'> }) {
    const { workout, list: series } = this.series!;
    if (this.upSize?.workout === workout && this.upSize.max === this.upMax) return;
    this.upSize = { workout, max: this.upMax };
    // La ligne de cadence est réservée à tous les paliers si la séance en a une ; en course, elle dit la vitesse de bande.
    this.node('stepCadence').hidden = !run && workout.steps.every((s) => s.cadenceRpm === undefined);
    const shapes = new Map<string, UpcomingItem[]>();
    workout.steps.forEach((_, i) => {
      const { items } = upcoming(workout.steps, series, i, ftpW, intensity, this.upMax, run?.zoneFn);
      shapes.set(items.map((it) => it.kind).join(), items);
    });
    const ghosts = [...shapes.values()].map((items) => {
      const g = hEl('div', 'hud-next-list');
      g.style.cssText = 'grid-area:1/1; visibility:hidden';
      g.setAttribute('aria-hidden', 'true');
      g.append(...items.map((it, k) => upItem(it, k, ftpW, run?.pace)));
      return g;
    });
    this.node('upStack').replaceChildren(this.node('upList'), ...ghosts);
  }

  /** Redessine le profil de séance quand la séance ou la FTP change. */
  private drawWorkout(workout: Workout, ftpW: number, zoneFn?: (f: number) => Exclude<Zone, 'free'>) {
    const key = `${workout.name}|${workout.steps.length}|${ftpW}|${workout.sport ?? ''}`;
    if (this.wo?.key === key) return;
    const svg = this.node('woSvg');
    svg.replaceChildren();
    const shapes = profileShapes(workout, ftpW, WO_W, WO_H, zoneFn).map((s) => svgEl('path', { d: s.d, class: s.zone }, svg));
    this.wo = { key, shapes, cursor: svgEl('line', { y1: -2, y2: WO_H, class: 'wo-cursor' }, svg) };
  }

  /** Le grand décompte du palier. Au-delà de cinq caractères (« 1:00:00 », « 1000 m »), il s'écrit plus petit : le panneau garde sa taille. */
  private stepLeft(v: string) {
    this.text('stepLeft', v);
    const long = v.length > 5;
    Object.assign(this.node('stepLeft').style, { fontSize: long ? '44px' : '64px', lineHeight: long ? '64px' : '' });
  }

  private node<T extends HTMLElement | SVGElement = HTMLElement>(k: string): T {
    return this.nodes.get(k) as T;
  }

  private text(k: string, v: string) {
    const n = this.nodes.get(k);
    if (n && n.textContent !== v) n.textContent = v;
  }

  private zone(k: string, id: string, label: string) {
    this.text(k, label);
    const n = this.node(k);
    n.dataset.z = id;
    n.dataset.short = id ? id.toUpperCase() : label; // « Z4 » : la version téléphone n'affiche que le numéro
  }

  private pct(w: number, ftpW: number) {
    return `${Math.min(1, Math.max(0, w / (ftpW * ZBAR_MAX))) * 100}%`;
  }

  private line(l: SVGLineElement, x: number) {
    l.style.display = '';
    l.setAttribute('x1', String(x));
    l.setAttribute('x2', String(x));
  }
}
