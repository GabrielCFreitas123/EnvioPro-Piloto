CREATE TABLE IF NOT EXISTS simulation_opt_outs (
  email TEXT PRIMARY KEY,
  draft_id TEXT NOT NULL,
  sector TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  FOREIGN KEY (draft_id, sector, email) REFERENCES simulation_decisions(draft_id, sector, email)
);

-- Snapshot the reason at execution time without rewriting older decisions.
CREATE TABLE IF NOT EXISTS simulation_opt_out_exclusions (
  draft_id TEXT NOT NULL,
  sector TEXT NOT NULL,
  email TEXT NOT NULL,
  PRIMARY KEY (draft_id, sector, email),
  FOREIGN KEY (draft_id, sector, email) REFERENCES simulation_decisions(draft_id, sector, email),
  FOREIGN KEY (email) REFERENCES simulation_opt_outs(email)
);
