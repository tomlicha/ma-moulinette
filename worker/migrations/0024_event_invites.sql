-- Invitations à un rendez-vous (src/server/events.ts, docs/superpowers/specs/2026-12-24-garage-tableau-porte-amis-design.md) :
-- qui invite qui (`inviter_id` invite `user_id`), et à quoi. `invited_at` en ms UTC. Tout part avec l'un ou l'autre compte,
-- ou avec le rendez-vous.
CREATE TABLE IF NOT EXISTS event_invites (
  event_id   TEXT    NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  user_id    TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  inviter_id TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  invited_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, user_id, inviter_id)
);
CREATE INDEX IF NOT EXISTS event_invites_user ON event_invites (user_id);
CREATE INDEX IF NOT EXISTS event_invites_inviter ON event_invites (inviter_id);
