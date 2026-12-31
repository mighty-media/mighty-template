-- Accounts whose history was just deleted, so that a push still on its way cannot bring it back.
-- Migrations are append-only and must stay safe to run twice.
CREATE TABLE IF NOT EXISTS deleted_owners (
  -- SHA-256 of the account id: enough to refuse that id, without keeping it.
  owner_hash bytea PRIMARY KEY,
  deleted_at timestamptz NOT NULL DEFAULT now()
);
