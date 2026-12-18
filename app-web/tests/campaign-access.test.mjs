import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acceptsLocalHost, acceptsLocalWrite } from '../lib/campaign-access.ts';

test('o servidor aceita apenas o host e a origem exatos do app local', () => {
  assert.equal(acceptsLocalHost('127.0.0.1:8787'), true);
  assert.equal(acceptsLocalWrite('http://127.0.0.1:8787'), true);
  assert.equal(acceptsLocalHost('example.test'), false);
  assert.equal(acceptsLocalWrite('https://example.test'), false);
  assert.equal(acceptsLocalWrite(undefined), false);
});
