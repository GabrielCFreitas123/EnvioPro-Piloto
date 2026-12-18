import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv, normalizeContacts } from '../lib/contacts.ts';

test('app web aceita a mesma planilha fictícia do fluxo Python', () => {
  const csv = readFileSync(new URL('../public/modelo-enviopro-consorcio.csv', import.meta.url), 'utf8');
  const [headers, ...rows] = parseCsv(csv);
  const contacts = normalizeContacts(rows, headers.indexOf('email'), headers.indexOf('nome'));
  assert.deepEqual(contacts.map((x) => x.status),
    ['Válido', 'Válido', 'Válido', 'Válido', 'Repetido', 'Inválido']);
});
