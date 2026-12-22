import { parseCsv, normalizeContacts } from './contacts.ts';

export const sectors = new Map([
  ['imoveis', 'Imóveis'],
  ['veiculos', 'Veículos'],
]);

export class SimulationError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function exampleCatalog(csv) {
  const [header, ...rows] = parseCsv(csv);
  const ix = label => header.indexOf(label);
  const index = [ix('email'), ix('nome'), ix('interesse'), ix('origem_consentimento'), ix('data_consentimento')];
  if (index.includes(-1)) throw new Error('A planilha fictícia não tem as colunas esperadas.');
  const [email, name, sector, source, date] = index;
  const contacts = normalizeContacts(rows, email, name);
  const catalog = new Map();
  for (const [i, c] of contacts.entries()) {
    if (c.status !== 'Válido' || !c.email.endsWith('@example.test')) continue;
    const row = rows[i];
    catalog.set(c.email, {
      name: c.nome,
      sector: row[sector],
      consent: Boolean(row[source]?.trim()) && /^\d{4}-\d{2}-\d{2}$/.test(row[date]?.trim() ?? ''),
    });
  }
  return catalog;
}

export function createSimulationStore(db, sampleCsv) {
  const catalog = exampleCatalog(sampleCsv);
  const findDraft = db.prepare('SELECT contacts FROM campaigns WHERE id = ?');
  const findRun = db.prepare('SELECT created_at FROM simulated_campaigns WHERE draft_id = ? AND sector = ?');
  const createRun = db.prepare('INSERT INTO simulated_campaigns VALUES (?, ?, ?)');
  const findRows = db.prepare(`
    SELECT d.name, d.email,
      CASE WHEN x.email IS NOT NULL THEN 'opted_out' ELSE d.decision END AS decision
    FROM simulation_decisions AS d
    LEFT JOIN simulation_opt_out_exclusions AS x USING (draft_id, sector, email)
    WHERE d.draft_id = ? AND d.sector = ? ORDER BY d.name, d.email
  `);
  const findOptOuts = db.prepare(`
    SELECT o.email, o.recorded_at FROM simulation_decisions AS d
    JOIN simulation_opt_outs AS o USING (email)
    WHERE d.draft_id = ? AND d.sector = ? ORDER BY o.email
  `);
  const isOptedOut = db.prepare('SELECT 1 FROM simulation_opt_outs WHERE email = ?');
  const insertOptOut = db.prepare(`
    INSERT INTO simulation_opt_outs (email, draft_id, sector, recorded_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (email) DO NOTHING
  `);
  const insertExclusion = db.prepare('INSERT INTO simulation_opt_out_exclusions (draft_id, sector, email) VALUES (?, ?, ?)');
  const insertRow = db.prepare('INSERT INTO simulation_decisions VALUES (?, ?, ?, ?, ?)');

  const findResponses = db.prepare(`
    SELECT d.name, r.email, r.kind, r.received_at
    FROM simulation_responses AS r JOIN simulation_decisions AS d USING (draft_id, sector, email)
    WHERE r.draft_id = ? AND r.sector = ?
    ORDER BY r.received_at DESC, r.email, r.kind
  `);
  const eligible = db.prepare(`
    SELECT 1 FROM simulation_decisions WHERE draft_id = ? AND sector = ? AND email = ? AND decision = 'simulated'
  `);
  const insertResponse = db.prepare(`
    INSERT INTO simulation_responses (draft_id, sector, email, kind, received_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (draft_id, sector, email, kind) DO NOTHING
  `);

  function read(id, sector) {
    const row = findRun.get(id, sector);
    if (!row) return null;
    const responses = findResponses.all(id, sector);
    const optOuts = findOptOuts.all(id, sector);
    const suppressed = new Set(optOuts.map(row => row.email));
    return {
      created_at: row.created_at,
      decisions: findRows.all(id, sector),
      responses,
      opt_outs: optOuts,
      pending: responses.filter(response => response.kind === 'useful' && !suppressed.has(response.email)),
    };
  }

  function simulate(id, sector) {
    if (!sectors.has(sector)) throw new SimulationError(400, 'Escolha um setor da simulação.');
    db.exec('BEGIN IMMEDIATE');
    try {
      const previous = read(id, sector);
      if (previous) {
        db.exec('COMMIT');
        return { ...previous, reused: true };
      }
      const draft = findDraft.get(id);
      if (!draft) throw new SimulationError(404, 'Rascunho não encontrado.');
      const draftContacts = JSON.parse(draft.contacts);
      const unique = [...new Set(draftContacts.map(c => c.email))];
      if (!unique.length || unique.some(email => !catalog.has(email))) {
        throw new SimulationError(422, 'Carregue o caso fictício e salve um rascunho antes de simular.');
      }
      createRun.run(id, sector, new Date().toISOString());
      for (const email of unique) {
        const data = catalog.get(email);
        const inSector = data.sector === sectors.get(sector);
        const optedOut = inSector && Boolean(isOptedOut.get(email));
        const decision = !inSector ? 'other_sector'
          : data.consent && !optedOut ? 'simulated' : 'no_consent';
        insertRow.run(id, sector, email, data.name, decision);
        if (optedOut) insertExclusion.run(id, sector, email);
      }
      const result = read(id, sector);
      db.exec('COMMIT');
      return { ...result, reused: false };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function recordResponse(id, sector, email, kind) {
    if (!sectors.has(sector)) throw new SimulationError(400, 'Escolha um setor da simulação.');
    if (kind !== 'useful' && kind !== 'automatic') throw new SimulationError(400, 'Escolha um tipo de resposta válido.');
    if (!findRun.get(id, sector)) throw new SimulationError(404, 'Registre a simulação antes de adicionar respostas.');
    if (!eligible.get(id, sector, email)) throw new SimulationError(422, 'Só contatos com tentativa simulada podem responder.');
    const { changes } = insertResponse.run(id, sector, email, kind, new Date().toISOString());
    return { ...read(id, sector), reused: changes === 0 };
  }

  function recordOptOut(id, sector, email) {
    if (!sectors.has(sector)) throw new SimulationError(400, 'Escolha um setor da simulação.');
    if (!findRun.get(id, sector)) throw new SimulationError(404, 'Registre a simulação antes do descadastro.');
    if (!eligible.get(id, sector, email)) throw new SimulationError(422, 'Só contatos com tentativa simulada podem pedir descadastro.');
    const { changes } = insertOptOut.run(email, id, sector, new Date().toISOString());
    return { ...read(id, sector), reused: changes === 0 };
  }

  return { read, simulate, recordResponse, recordOptOut };
}
