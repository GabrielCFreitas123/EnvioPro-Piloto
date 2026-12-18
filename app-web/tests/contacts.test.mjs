import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, normalizeContacts, personalize } from '../lib/contacts.ts';
test('CSV aceita ponto e vírgula, BOM, aspas e quebra dentro de campo', () => {
  assert.deepEqual(
    parseCsv(
      '\uFEFFnome;email\r\n"Ana; Maria";ana@example.com\r\n"João\nSilva";joao@example.com',
    ),
    [
      ['nome', 'email'],
      ['Ana; Maria', 'ana@example.com'],
      ['João\nSilva', 'joao@example.com'],
    ],
  );
});
test('validação remove vazios, identifica duplicados sem diferenciar caixa e bloqueia inválidos', () => {
  const result = normalizeContacts(
    [
      ['Ana', 'ANA@example.com'],
      ['Ana 2', 'ana@example.com'],
      ['Erro', 'inválido'],
      ['', ''],
    ],
    1,
    0,
  );
  assert.deepEqual(
    result.map((x) => x.status),
    ['Válido', 'Repetido', 'Inválido'],
  );
});
test('personalização não interpreta HTML e substitui todas as ocorrências', () => {
  assert.equal(
    personalize('Olá {{nome}}. {{nome}}!', {
      nome: '<Ana>',
      email: 'ana@example.com',
    }),
    'Olá <Ana>. <Ana>!',
  );
});
test('CSV rejeita aspas não fechadas', () =>
  assert.throws(() => parseCsv('nome,email\n"Ana,a@example.test')));

test('personalização preserva as chaves que vieram da planilha', () => {
  assert.equal(
    personalize('Olá {{nome}}. Seu e-mail é {{email}}.', {
      nome: 'Cliente {{email}}',
      email: 'ana@example.com',
    }),
    'Olá Cliente {{email}}. Seu e-mail é ana@example.com.',
  );
});

test('normalização respeita as colunas selecionadas e limpa espaços', () => {
  assert.deepEqual(
    normalizeContacts([['extra', ' ANA@EXAMPLE.COM ', ' Ana ']], 1, 2),
    [{ nome: 'Ana', email: 'ana@example.com', status: 'Válido' }],
  );
});
