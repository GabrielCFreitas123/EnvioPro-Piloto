import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('roadmap do app e do GitHub seguem a mesma fonte', async () => {
  const data = JSON.parse(
    await readFile(new URL('../lib/roadmap.json', import.meta.url), 'utf8'),
  );
  assert.deepEqual(
    data.map((s) => s.id),
    ['pronto', 'proximo', 'futuro'],
  );
  for (const section of data) {
    assert.ok(section.items.length);
  }
  const run = spawnSync(
    process.execPath,
    [
      fileURLToPath(
        new URL('../scripts/atualizar-roadmap.mjs', import.meta.url),
      ),
      '--check',
    ],
    { encoding: 'utf8' },
  );
  assert.equal(run.status, 0, run.stderr);
});
