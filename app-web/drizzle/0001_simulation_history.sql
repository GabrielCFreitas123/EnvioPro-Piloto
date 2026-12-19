CREATE TABLE IF NOT EXISTS simulated_campaigns (
  draft_id TEXT NOT NULL,
  sector TEXT NOT NULL CHECK (sector IN ('imoveis', 'veiculos')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (draft_id, sector),
  FOREIGN KEY (draft_id) REFERENCES campaigns(id)
);

CREATE TABLE IF NOT EXISTS simulation_decisions (
  draft_id TEXT NOT NULL,
  sector TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('simulated', 'no_consent', 'other_sector')),
  PRIMARY KEY (draft_id, sector, email),
  FOREIGN KEY (draft_id, sector) REFERENCES simulated_campaigns(draft_id, sector)
);
