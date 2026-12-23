import { lookOf, type Look, type LookSport, type Wardrobe } from '../domain/progress/wardrobe/saved';

export interface LookAnnouncerDeps {
  wardrobe(): Wardrobe;
  /** Le sport choisi au garage. */
  garageSport(): LookSport;
  /** Une sortie à vélo est en cours. */
  riding(): boolean;
  send(look: Look): void;
}

/**
 * Mon allure, telle que les autres la voient : à pied dès que le garage est en course, même avant le départ, sauf pendant
 * une sortie à vélo. Une seule responsabilité : la composer et la donner à envoyer ; ne renvoyer que ce qui change est
 * l'affaire de la salle (`WorldClient.setLook`).
 */
export class LookAnnouncer {
  constructor(private readonly deps: LookAnnouncerDeps) {}

  /** Le sport, la sortie ou le vestiaire ont peut-être changé. */
  check(): void {
    const sport = this.deps.riding() ? 'bike' : this.deps.garageSport();
    this.deps.send(lookOf(this.deps.wardrobe(), sport));
  }
}
