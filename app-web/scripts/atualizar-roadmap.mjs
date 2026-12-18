import { readFile, writeFile } from 'node:fs/promises';

const source = new URL('../lib/roadmap.json', import.meta.url);
const target = new URL('../docs/ROADMAP.md', import.meta.url);
const roadmap = JSON.parse(await readFile(source, 'utf8'));

const header = [
  '# Roadmap do EnvioPro',
  '',
  '[← Voltar à apresentação](../README.md)',
  '',
  'O que está pronto, o que vem primeiro e o que ainda precisa de avaliação. Ideias não têm data de entrega.',
  '',
  'O atalho **Roadmap** no topo do aplicativo abre esta mesma lista sem sair do editor.',
  '',
];
const sections = roadmap.flatMap(({ label, items }) => [
  `## ${label}`,
  '',
  ...items.map((item) => `- ${item}`),
  '',
]);
const footer = [
  '## Como atualizar',
  '',
  'Edite [a lista de entregas](../lib/roadmap.json) e rode `node scripts/atualizar-roadmap.mjs`. Use “Em desenvolvimento” só quando o trabalho já tiver começado.',
  '',
];
const result = [...header, ...sections, ...footer].join('\n');

if (process.argv.includes('--check')) {
  if ((await readFile(target, 'utf8')) !== result) {
    throw new Error(
      'Roadmap desatualizado. Rode node scripts/atualizar-roadmap.mjs.',
    );
  }
} else {
  await writeFile(target, result);
}
