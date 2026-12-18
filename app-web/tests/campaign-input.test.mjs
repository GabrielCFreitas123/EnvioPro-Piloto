import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDraft, readDraft } from '../lib/campaign-input.ts';

const base = {
  name: ' Teste ',
  subject: ' Olá {{nome}} ',
  body: '  Olá, {{nome}}!\n',
  contacts: [{ nome: ' Ana ', email: 'ANA@example.test', status: 'Inválido' }],
};
const request = (body, type = 'application/json') =>
  new Request('http://localhost/api/campaigns', {
    method: 'POST',
    headers: { 'Content-Type': type },
    body,
  });

test('normaliza dados no servidor sem confiar no status enviado pelo cliente', async () => {
  const d = await readDraft(request(JSON.stringify(base)));
  assert.equal(d.name, 'Teste');
  assert.equal(d.subject, 'Olá {{nome}}');
  assert.equal(d.body, base.body);
  assert.deepEqual(d.contacts, [
    { nome: 'Ana', email: 'ana@example.test', status: 'Válido' },
  ]);
});

test('rejeita dados malformados, contatos inválidos e duplicados', async () => {
  assert.throws(() => normalizeDraft(null), { publicStatus: 400 });
  for (const contacts of [
    [null],
    [{ nome: 'Teste', email: 'inválido' }],
    [base.contacts[0], base.contacts[0]],
  ]) {
    assert.throws(() => normalizeDraft({ ...base, contacts }), {
      publicStatus: 400,
    });
  }
  await assert.rejects(readDraft(request('{')), { publicStatus: 400 });
  await assert.rejects(readDraft(request(JSON.stringify(base), 'text/plain')), {
    publicStatus: 415,
  });
});

test('limite conta bytes durante a leitura, mesmo sem content-length', async () => {
  const big = request('é'.repeat(1_000_001));
  assert.equal(big.headers.get('content-length'), null);
  await assert.rejects(readDraft(big), { publicStatus: 413 });
});
