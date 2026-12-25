-- « Non merci » à une invitation (src/server/events.ts) : ce rendez-vous ne s'affiche plus à la porte de qui refuse, qui que
-- ce soit qui l'y invite. Les lignes d'event_invites restent : qui a invité n'apprend pas le refus. `declined_at` en ms UTC.
CREATE TABLE IF NOT EXISTS event_declines (
  event_id    TEXT    NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  user_id     TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  declined_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, user_id)
);
CREATE INDEX IF NOT EXISTS event_declines_user ON event_declines (user_id);
