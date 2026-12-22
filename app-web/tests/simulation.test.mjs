import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSimulationStore, SimulationError } from '../lib/simulation.mjs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const sample = read('public/modelo-enviopro-consorcio.csv');
const emails = ['ana@example.test', 'bia@example.test', 'caio@example.test', 'dani@example.test'];

function open(file=':memory:') {
  const db = new DatabaseSync(file);
  db.exec(read('drizzle/0000_flowery_pixie.sql'));
  db.exec(read('drizzle/0001_simulation_history.sql'));
  db.exec(read('drizzle/0002_simulated_responses.sql'));
  db.exec(read('drizzle/0003_simulated_opt_outs.sql'));
  return { db, store: createSimulationStore(db, sample) };
}

function draft(db, id, contacts=emails) {
  db.prepare('INSERT INTO campaigns VALUES (?, ?, ?, ?, ?, ?)').run(
    id, 'Campanha fictícia', 'Revisão', 'Exemplo', JSON.stringify(contacts.map(email => ({email}))), '2026-12-18T00:00:00Z',
  );
}

test('Imóveis: dois elegíveis, um sem consentimento e um de outro setor', t => {
  const { db, store } = open();
  t.after(() => db.close());
  draft(db, 'a');
  const run = store.simulate('a', 'imoveis');
  assert.deepEqual(run.decisions.map(x => [x.email, x.decision]), [
    ['ana@example.test', 'simulated'], ['bia@example.test', 'simulated'],
    ['caio@example.test', 'no_consent'], ['dani@example.test', 'other_sector'],
  ]);
  assert.equal(run.reused, false);
});

test('repetir a campanha conserva o histórico e não duplica o registro', t => {
  const { db, store } = open();
  t.after(() => db.close());
  draft(db, 'b');
  const run = store.simulate('b', 'imoveis');
  const again = store.simulate('b', 'imoveis');
  assert.equal(again.reused, true);
  assert.equal(again.created_at, run.created_at);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM simulation_decisions').get().n, 4);
  assert.throws(() => db.prepare('INSERT INTO simulation_decisions VALUES (?, ?, ?, ?, ?)').run(
    'b','imoveis','ana@example.test','Outro','simulated',
  ), /UNIQUE/);
});

test('falha no meio da campanha desfaz gravações parciais e permite tentar novamente', t => {
  const { db, store } = open();
  t.after(() => db.close());
  draft(db, 'retry');
  // Falha na segunda linha, depois de a campanha e a primeira decisão serem inseridas.
  db.exec(`
    CREATE TEMP TRIGGER fail_second_decision
    BEFORE INSERT ON simulation_decisions
    WHEN NEW.email = 'bia@example.test'
    BEGIN
      SELECT RAISE(ABORT, 'falha simulada na gravação');
    END;
  `);
  assert.throws(() => store.simulate('retry', 'imoveis'), /falha simulada na gravação/);
  assert.equal(store.read('retry', 'imoveis'), null);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM simulated_campaigns').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM simulation_decisions').get().n, 0);

  db.exec('DROP TRIGGER fail_second_decision');
  const recovered = store.simulate('retry', 'imoveis');
  assert.equal(recovered.reused, false);
  assert.equal(recovered.decisions.length, 4);
  assert.equal(recovered.decisions.filter(row => row.decision === 'simulated').length, 2);
  assert.deepEqual(store.simulate('retry', 'imoveis').decisions, recovered.decisions);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM simulation_decisions').get().n, 4);
});

test('o histórico é recuperado ao reabrir o banco e outro setor é independente', () => {
  const dir = mkdtempSync(join(tmpdir(), 'enviopro-teste-'));
  const file = join(dir, 'teste.sqlite3');
  const first = open(file);
  try {
    draft(first.db, 'c');
    const run = first.store.simulate('c', 'imoveis');
    first.db.close();
    const second = open(file);
    try {
      assert.deepEqual(second.store.read('c','imoveis').decisions, run.decisions);
      assert.equal(second.store.simulate('c','veiculos').decisions.find(x => x.decision === 'simulated')?.email, 'dani@example.test');
    } finally { second.db.close(); }
  } finally {
    if (first.db.isOpen) first.db.close();
    rmSync(dir, {recursive:true, force:true});
  }
});

test('contatos fora do catálogo, rascunho ausente e setor inválido falham sem gravar', t => {
  const { db, store } = open();
  t.after(() => db.close());
  draft(db, 'd', ['fora-do-catalogo@example.test']);
  for (const [id, sector, status] of [['d','imoveis',422],['nao-existe','imoveis',404],['d','outro',400]]) {
    assert.throws(() => store.simulate(id, sector), e => e instanceof SimulationError && e.status === status);
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM simulated_campaigns').get().n, 0);
});

test('resposta útil cria uma pendência; automática fica só no histórico', t => {
  const { db, store } = open();
  t.after(() => db.close());
  draft(db, 'responses');
  store.simulate('responses', 'imoveis');
  const automatic = store.recordResponse('responses', 'imoveis', emails[0], 'automatic');
  assert.equal(automatic.responses.length, 1);
  assert.deepEqual(automatic.pending, []);
  const useful = store.recordResponse('responses', 'imoveis', emails[0], 'useful');
  assert.equal(useful.responses.length, 2);
  assert.deepEqual(useful.pending.map(x => x.email), [emails[0]]);
  assert.equal(useful.reused, false);
  const repeated = store.recordResponse('responses', 'imoveis', emails[0], 'useful');
  assert.deepEqual(repeated.pending, useful.pending);
  assert.deepEqual(repeated.responses, useful.responses);
  assert.equal(repeated.reused, true);
});

test('resposta inexistente, não elegível ou inválida não altera o banco', t => {
  const { db, store } = open();
  t.after(() => db.close());
  draft(db, 'blocked');
  const args = ['blocked', 'imoveis'];
  const statusIs = status => error => error instanceof SimulationError && error.status === status;
  assert.throws(() => store.recordResponse(...args, emails[0], 'useful'), statusIs(404));
  store.simulate(...args);
  for (const contact of [emails[2], emails[3], 'outsider@example.test']) {
    assert.throws(() => store.recordResponse(...args, contact, 'useful'), statusIs(422));
  }
  assert.throws(() => store.recordResponse(...args, emails[0], 'qualquer'), statusIs(400));
  assert.deepEqual(store.read(...args).responses, []);
});

test('reabrir o SQLite preserva pendência e histórico sem contaminar outro setor', () => {
  const dir = mkdtempSync(join(tmpdir(), 'enviopro-respostas-'));
  const file = join(dir, 'teste.sqlite3');
  try {
    const first = open(file);
    let saved;
    try {
      draft(first.db, 'persist');
      first.store.simulate('persist', 'imoveis');
      saved = first.store.recordResponse('persist', 'imoveis', emails[0], 'useful');
    } finally { first.db.close(); }
    const second = open(file);
    try {
      assert.deepEqual(second.store.read('persist', 'imoveis').pending, saved.pending);
      assert.deepEqual(second.store.read('persist', 'imoveis').responses, saved.responses);
      assert.deepEqual(second.store.simulate('persist', 'veiculos').pending, []);
    } finally { second.db.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('descadastro é único e exclui o contato só de campanhas novas', t => {
  const { db, store } = open();
  t.after(() => db.close());
  draft(db, 'original');
  const before = store.simulate('original', 'imoveis');
  const response = store.recordResponse('original', 'imoveis', emails[0], 'useful');
  assert.equal(response.pending.length, 1);

  const optedOut = store.recordOptOut('original', 'imoveis', emails[0]);
  assert.equal(optedOut.reused, false);
  assert.deepEqual(optedOut.responses, response.responses);
  assert.deepEqual(optedOut.pending, []);
  assert.deepEqual(optedOut.decisions, before.decisions);
  const duplicate = store.recordOptOut('original', 'imoveis', emails[0]);
  assert.equal(duplicate.reused, true);
  assert.deepEqual(duplicate.opt_outs, optedOut.opt_outs);
  assert.deepEqual(store.simulate('original', 'imoveis').decisions, before.decisions);

  draft(db, 'later');
  const next = store.simulate('later', 'imoveis');
  assert.deepEqual(next.decisions.map(x => [x.email, x.decision]), [
    [emails[0], 'opted_out'], [emails[1], 'simulated'],
    [emails[2], 'no_consent'], [emails[3], 'other_sector'],
  ]);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM simulation_opt_outs').get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM simulation_opt_out_exclusions').get().n, 1);
});

test('descadastro global limpa retornos de várias campanhas e mantém o histórico', t => {
  const { db, store } = open();
  t.after(() => db.close());
  for (const id of ['primeira', 'segunda']) {
    draft(db, id);
    store.simulate(id, 'imoveis');
    assert.equal(store.recordResponse(id, 'imoveis', emails[0], 'useful').pending.length, 1);
  }
  draft(db, 'anterior-sem-resposta');
  store.simulate('anterior-sem-resposta', 'imoveis');
  store.recordOptOut('segunda', 'imoveis', emails[0]);
  for (const id of ['primeira', 'segunda']) {
    const result = store.read(id, 'imoveis');
    assert.deepEqual(result.pending, []);
    assert.equal(result.responses.length, 1);
    assert.equal(result.decisions.filter(row => row.decision === 'simulated').length, 2);
  }
  // Uma resposta histórica tardia não pode reativar a fila.
  const late = store.recordResponse('anterior-sem-resposta', 'imoveis', emails[0], 'useful');
  assert.equal(late.responses.length, 1);
  assert.deepEqual(late.pending, []);
  draft(db, 'terceira');
  const next = store.simulate('terceira', 'imoveis');
  assert.equal(next.decisions.find(row => row.email === emails[0]).decision, 'opted_out');
  assert.equal(next.decisions.filter(row => row.decision === 'simulated').length, 1);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});

test('só um contato fictício com tentativa simulada pode registrar descadastro', t => {
  const { db, store } = open();
  t.after(() => db.close());
  draft(db, 'opt-out-errors');
  const args = ['opt-out-errors', 'imoveis'];
  const statusIs = status => error => error instanceof SimulationError && error.status === status;
  assert.throws(() => store.recordOptOut(...args, emails[0]), statusIs(404));
  store.simulate(...args);
  for (const contact of [emails[2], emails[3], 'outsider@example.test']) {
    assert.throws(() => store.recordOptOut(...args, contact), statusIs(422));
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM simulation_opt_outs').get().n, 0);
});

test('banco anterior migra sem perder respostas; descadastro persiste após reabertura', () => {
  const dir = mkdtempSync(join(tmpdir(), 'enviopro-opt-outs-'));
  const file = join(dir, 'teste.sqlite3');
  try {
    const legacy = new DatabaseSync(file);
    try {
      for (const migration of ['0000_flowery_pixie', '0001_simulation_history', '0002_simulated_responses']) {
        legacy.exec(read('drizzle/' + migration + '.sql'));
      }
      draft(legacy, 'legacy');
      legacy.prepare('INSERT INTO simulated_campaigns VALUES (?, ?, ?)').run('legacy', 'imoveis', '2026-12-18T00:00:00Z');
      legacy.prepare('INSERT INTO simulation_decisions VALUES (?, ?, ?, ?, ?)').run('legacy', 'imoveis', emails[0], 'Ana', 'simulated');
      legacy.prepare('INSERT INTO simulation_responses VALUES (?, ?, ?, ?, ?)').run('legacy', 'imoveis', emails[0], 'useful', '2026-12-18T00:01:00Z');
    } finally { legacy.close(); }
    const first = open(file);
    try {
      assert.equal(first.store.read('legacy', 'imoveis').pending.length, 1);
      first.store.recordOptOut('legacy', 'imoveis', emails[0]);
    } finally { first.db.close(); }
    const second = open(file);
    try {
      assert.equal(second.store.read('legacy', 'imoveis').responses.length, 1);
      assert.equal(second.store.read('legacy', 'imoveis').pending.length, 0);
      draft(second.db, 'later');
      assert.equal(second.store.simulate('later', 'imoveis').decisions.find(row => row.email === emails[0]).decision, 'opted_out');
      assert.deepEqual(second.db.prepare('PRAGMA foreign_key_check').all(), []);
    } finally { second.db.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
