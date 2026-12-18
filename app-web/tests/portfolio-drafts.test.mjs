import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listPortfolioDrafts, savePortfolioDraft } from '../lib/portfolio-drafts.ts';

const draft = {
  name: 'Teste', subject: 'Olá, {{nome}}', body: 'Mensagem de teste',
  contacts: [{nome: 'Ana Exemplo', email: 'ana@example.test'}],
};

test('a vitrine mantém rascunhos separados por navegador e recarrega o conteúdo', () => {
  const values = new Map();
  const storage = {getItem: (k) => values.get(k), setItem: (k,v) => values.set(k,v)};
  const saved = savePortfolioDraft(storage, draft);
  assert.equal(listPortfolioDrafts(storage)[0].id, saved.id);
  assert.equal(listPortfolioDrafts(storage)[0].subject, draft.subject);
  assert.deepEqual(listPortfolioDrafts({getItem: () => null}), []);
});

test('a vitrine rejeita contatos que não são de exemplo antes de gravar', () => {
  assert.throws(() => savePortfolioDraft({setItem: () => assert.fail('não deve gravar')}, {
    ...draft, contacts: [{nome:'Exemplo', email:'ana@example.invalid'}],
  }), /e-mails de exemplo/);
});
