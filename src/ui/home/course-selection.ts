import { tr } from '../../shared/i18n/tr';
import type { CourseDef, NetworkDef, RoadNetwork } from '../../domain/course/network';
import { fmt1 } from '../ride/hud-model';

/** « Monde · Mont Royal · Hiver » : la ligne au-dessus du nom du parcours, sa saison (celle de l'hiver pendant la saison, s'il en a une). */
export function courseKicker(course: CourseDef, world: Pick<NetworkDef, 'tagline' | 'name'>, winter: boolean): string {
  return tr('Monde · {name}', { name: (winter ? course.winterTagline : undefined) ?? course.tagline ?? world.tagline ?? world.name });
}

/** Les parcours proposés à ce sport : le stade ne se court qu'à pied. */
export function coursesFor(network: Pick<RoadNetwork, 'courses'>, sport: 'bike' | 'run'): CourseDef[] {
  return network.courses.filter((c) => !c.sport || c.sport === sport);
}

/** « 16,0 km · +370 m » : la longueur de la boucle et ce qu'elle monte. Un parcours plat n'affiche pas de montée. */
export function courseSummary(stats: { lengthM: number; climbM: number }): string {
  const km = `${fmt1(stats.lengthM / 1000)} km`;
  return stats.climbM >= 40 ? `${km} · +${Math.round(stats.climbM / 10) * 10} m` : tr('{km} · plat', { km });
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * Le parcours retenu, gardé d'une visite à l'autre. Sans DOM : le menu de choix ne fait que l'afficher. Il ne s'ouvre
 * qu'hors sortie (changer de parcours en route ferait repartir du village).
 */
export class CourseSelection {
  /** Le choix de la personne, gardé même quand le sport du moment ne le propose pas. */
  private wanted: CourseDef;
  private sport: 'bike' | 'run' = 'bike';

  constructor(
    private readonly network: RoadNetwork,
    private readonly store: Store,
    private readonly storeKey: string,
  ) {
    let saved: string | null = null;
    try {
      saved = store.getItem(storeKey);
    } catch {
      /* stockage bloqué : on prend le parcours par défaut */
    }
    this.wanted = network.course(saved ?? undefined)!;
  }

  /** Les parcours proposés à ce sport. */
  get courses(): CourseDef[] {
    return coursesFor(this.network, this.sport);
  }

  get selected(): CourseDef {
    return this.courses.includes(this.wanted) ? this.wanted : this.courses[0]!;
  }

  /** Change de sport. Vrai si le parcours retenu change avec lui. */
  setSport(sport: 'bike' | 'run'): boolean {
    const before = this.selected;
    this.sport = sport;
    return this.selected !== before;
  }

  /** Retient le parcours `id`. Faux s'il est inconnu ou déjà retenu. */
  select(id: string): boolean {
    const next = this.courses.find((c) => c.id === id);
    if (!next || next === this.selected) return false;
    this.wanted = next;
    try {
      this.store.setItem(this.storeKey, next.id);
    } catch {
      /* stockage plein ou bloqué : le choix vaut pour cette visite */
    }
    return true;
  }
}
