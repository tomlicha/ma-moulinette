/** Le joueur connecté, tel que le serveur le décrit et que la page l'affiche. */
export interface User {
  id: string;
  displayName: string;
  /** Faux tant que le coureur n'a pas validé son nom : il n'apparaît pas aux autres avant. */
  nameConfirmed: boolean;
  /** Compte de développement : garde en ligne les outils d’essai (trainer et tapis simulés). Absent : non. */
  dev?: boolean;
  /** Compte de démonstration (vérification App Store) : privé, les autres coureurs ne le voient jamais. Absent : non. */
  demo?: boolean;
  /** Pièces du vestiaire réservées à ce compte (réglées en base, colonne `users.pieces`). Absent : aucune. */
  pieces?: string[];
  /** Les comptes qui offrent une pièce à qui roule avec eux en groupe : compte → pièces (`users.meet_pieces`). Absent : aucun. */
  meetGifts?: Record<string, string[]>;
}
