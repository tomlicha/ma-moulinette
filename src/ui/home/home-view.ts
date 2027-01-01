// Polices et feuille des écrans posés sur fond crème (accueil, Séances, fiche du coureur, roulette).
import { tr } from '../../shared/i18n/tr';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import './home.css';
import type { CourseDef, RoadNetwork } from '../../domain/course/network';
import { renderCourseSparkline } from '../../domain/course/network-map';
import { setBlocked, type BlockReason } from '../shared/blocked';
import { byId } from '../shared/dom';
import { setupCourseMap, type CourseMap } from './course-map';
import { setupCoursePicker, type CoursePicker } from './course-picker';
import { courseKicker, courseSummary } from './course-selection';
import { COURSE_SCENE } from './home-course-art';
import { HOME_SCENES } from './home-scenes';
import { setupHomeBackground } from './home-background';

/** Ce que le coureur peut demander depuis l'accueil. */
export interface HomeViewActions {
  /** Le parcours retenu change (y compris le premier, au chargement de la page). */
  courseSelected(course: CourseDef): void;
  /** « Rouler » : ouvre la sortie et la lance. */
  startRide(): void;
  /** « Rouler » alors qu'une sortie est déjà en cours : on la reprend. */
  resumeRide(): void;
}

/** La scène de fond qui ressemble à chaque parcours (par le nom de la scène). */

/**
 * L'accueil (docs/design/accueil-refonte.md) : le monde du parcours retenu (nom, description, scène), la ligne « Ta sortie »
 * avec « Rouler », les parcours en vignettes et, sur téléphone, le sélecteur ‹ › qui les remplace. La colonne des séances
 * est dans `HomeWorkoutsView`. Il demande (`HomeViewActions`) ; ce que le choix change est dans composition/workout.ts.
 */
export class HomeView {
  private readonly picker: CoursePicker;
  private readonly map: CourseMap;
  private readonly rideBtn = byId<HTMLButtonElement>('home-ride');
  private workoutLine = '';

  constructor(
    private readonly network: RoadNetwork,
    prefs: Pick<Storage, 'getItem' | 'setItem'>,
    rideActive: () => boolean,
    actions: HomeViewActions,
    /** Saison d'hiver : Montréal et Mont-Tremblant s'annoncent sous la neige. */
    winter = false,
  ) {
    const scenes = network.courses.map((c) => HOME_SCENES.find((s) => s.name === COURSE_SCENE[c.id]) ?? HOME_SCENES[0]!);
    const background = setupHomeBackground(byId('home-scenes'), undefined, undefined, scenes, Infinity);
    // La grande carte du monde : ouverte par « Voir la carte du monde » (la touche cachée `course-map` porte la miniature). Créée avant le choix, qui l'appelle d'emblée.
    const map = (this.map = setupCourseMap(network, {
      thumb: byId<HTMLButtonElement>('course-map'),
      dialog: byId<HTMLDialogElement>('map-dialog'),
      title: byId('map-title'),
      description: byId('map-desc'),
      plan: byId('map-plan'),
      profile: byId('map-profile'),
      close: byId<HTMLButtonElement>('map-close'),
    }));
    byId('home-map-link').addEventListener('click', () => byId('course-map').click());
    this.picker = setupCoursePicker({
      root: byId('course-thumbs'),
      network,
      store: prefs,
      storeKey: 'mamoulinette.course',
      onSelect: (course) => {
        const world = network.worldOf(course.id);
        byId('home-world-kicker').textContent = courseKicker(course, world.def, winter);
        byId('home-title').textContent = course.name;
        byId('home-desc').textContent = course.description;
        const credit = byId('home-credit');
        credit.textContent = course.credit ?? '';
        credit.hidden = !course.credit;
        background.show(network.courses.indexOf(course));
        map.show(course);
        this.showCourse(course);
        actions.courseSelected(course);
      },
    });
    byId('home-course-prev').addEventListener('click', () => this.picker.step(-1));
    byId('home-course-next').addEventListener('click', () => this.picker.step(1));
    // « Rouler » : une sortie déjà en cours se reprend ; sinon on la lance sur le parcours retenu.
    this.rideBtn.addEventListener('click', () => (rideActive() ? actions.resumeRide() : actions.startRide()));
  }

  /** Le parcours retenu (son identifiant). */
  selectedCourseId(): string {
    return this.picker.selected();
  }

  /** Retient un parcours, comme un toucher sur sa vignette (la carte des parcours). */
  chooseCourse(id: string): void {
    this.picker.choose(id);
  }

  /** La carte détaillée (carrefours, altitudes, kilomètres) d'un parcours, sans le choisir. */
  openCourseDetail(id: string): void {
    this.map.open(this.network.course(id)!);
  }

  /** « avec Sweet spot 2×20 · 50 min en ERG » : ce qu'on roulera, sous le parcours dans « Ta sortie ». */
  setWorkoutLine(text: string): void {
    this.workoutLine = text;
    byId('home-trip-workout').textContent = this.tripLine();
  }

  /**
   * Vélo ou course à pied (le choix du garage) : « Rouler » devient « Courir », « Ta sortie » devient « Ta course ». La
   * ligne de séance est celle du sport (les séances proposées sont celles du garage).
   */
  setSport(sport: 'bike' | 'run'): void {
    this.picker.setSport(sport);
    this.showRank(this.network.course(this.picker.selected())!); // le total change avec le sport
    const run = sport === 'run';
    byId('home-ride-label').textContent = run ? tr('Courir') : tr('Rouler');
    byId('home-trip-kicker').textContent = run ? tr('Ta course') : tr('Ta sortie');
    byId('home-trip-workout').textContent = this.tripLine();
  }


  private tripLine(): string {
    return this.workoutLine;
  }

  /** Le bouton « Rouler » dit pourquoi il est indisponible (un trainer manque), ou ne dit rien. */
  setRideBlock(reason: BlockReason | undefined): void {
    setBlocked(this.rideBtn, reason);
  }

  private showRank(course: CourseDef): void {
    const list = this.picker?.courses() ?? this.network.courses.filter((c) => !c.sport);
    byId('home-course-rank').textContent = tr('Parcours {n} / {list}', { n: list.indexOf(course) + 1, list: list.length });
  }

  private showCourse(course: CourseDef): void {
    const summary = courseSummary(this.network.courseStats(course));
    byId('home-trip-course').textContent = `${course.name} · ${summary}`;
    byId('home-trip-workout').textContent = this.tripLine();
    // Appelée dès la création du sélecteur (premier choix) : `this.picker` n'existe pas encore, on compte sans lui.
    this.showRank(course);
    byId('home-course-summary').textContent = summary;
    byId('home-course-spark').innerHTML = renderCourseSparkline(this.network, course.id).svg; // dessin issu de nos propres données
  }
}
