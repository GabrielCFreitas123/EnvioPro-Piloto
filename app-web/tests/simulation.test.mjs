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
