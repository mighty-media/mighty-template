-- Append-only document history, the server side of packages/data.
-- Migrations are append-only and must stay safe to run twice.
CREATE TABLE IF NOT EXISTS versions (
  -- Pull cursor. Writes of one owner are serialised (see functions/api), so per owner
  -- a higher seq is never visible before a lower one.
  seq bigint GENERATED ALWAYS AS IDENTITY,
  -- Set from the Appwrite session, never from the request body.
  owner_id text NOT NULL,
  -- Client generated, unique per owner so that nobody can squat another user's ids.
  id text NOT NULL,
  document_id text NOT NULL,
  kind text NOT NULL,
  parent_id text,
  merge_parent_id text,
  content text NOT NULL,
  deleted boolean NOT NULL,
  device_id text NOT NULL,
  created_at bigint NOT NULL,
  PRIMARY KEY (owner_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS versions_pull ON versions (owner_id, seq);
