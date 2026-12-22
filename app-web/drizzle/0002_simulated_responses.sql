CREATE TABLE IF NOT EXISTS simulation_responses (
  draft_id TEXT NOT NULL,
  sector TEXT NOT NULL,
  email TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('useful', 'automatic')),
  received_at TEXT NOT NULL,
  PRIMARY KEY (draft_id, sector, email, kind),
  FOREIGN KEY (draft_id, sector, email) REFERENCES simulation_decisions(draft_id, sector, email)
);
