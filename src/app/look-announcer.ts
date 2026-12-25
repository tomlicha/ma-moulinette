/** Dit à la salle ce que les autres doivent voir de moi : mon sport du moment, sa tenue, ce que je fais. */
import { myLook, type Activity, type Look, type LookSport } from '../domain/progress/wardrobe/look';
import type { Wardrobe } from '../domain/progress/wardrobe/saved';

export interface LookAnnouncerDeps {
  wardrobe(): Wardrobe;
  /** Le sport montré au garage. */
  garageSport(): LookSport;
  /** Sortie à vélo en cours. */
  riding(): boolean;
  /** Course à pied en cours. */
  running(): boolean;
  /** Une séance structurée se déroule. */
  workout(): boolean;
  /** Je suis dans un groupe. */
  group(): boolean;
  /** Reçoit l'allure à chaque contrôle : à lui de ne l'envoyer que si elle a changé. */
  send(look: Look): void;
}

export class LookAnnouncer {
  constructor(private readonly deps: LookAnnouncerDeps) {}

  check(): void {
    const d = this.deps;
    const running = d.running();
    const riding = !running && d.riding();
    // La règle de la vue pour moi (composition/run.ts) : à pied dès que le garage est en course, sauf en sortie à vélo.
    const sport: LookSport = running || (!riding && d.garageSport() === 'run') ? 'run' : 'bike';
    const activity: Activity = running ? 'run' : !riding ? 'idle' : d.group() ? 'group' : d.workout() ? 'workout' : 'free';
    d.send(myLook(d.wardrobe(), sport, activity));
  }
}
